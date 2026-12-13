import Foundation
import Darwin

let home = FileManager.default.homeDirectoryForCurrentUser
let folder = home.appendingPathComponent("Library/Application Support/BudimasPrintAgent")
let configPath = ProcessInfo.processInfo.environment["BUDIMAS_CONFIG"] ?? folder.appendingPathComponent("settings.plist").path
let settings = (try? Data(contentsOf: URL(fileURLWithPath: configPath))).flatMap { try? PropertyListSerialization.propertyList(from: $0, format: nil) as? [String:String] } ?? [:]
let allowedOrigin = settings["origin"] ?? ProcessInfo.processInfo.environment["BUDIMAS_ORIGIN"] ?? ""
let token = settings["token"] ?? ProcessInfo.processInfo.environment["BUDIMAS_TOKEN"] ?? ""
let browser = settings["browser"] ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
let port = UInt16(ProcessInfo.processInfo.environment["BUDIMAS_PORT"] ?? "18181") ?? 18181
let url = URLComponents(string: allowedOrigin)
guard token.count >= 24, let u = url, ["https","http"].contains(u.scheme ?? ""), u.host != nil, u.user == nil, u.password == nil, u.query == nil, u.fragment == nil, u.path.isEmpty, FileManager.default.isExecutableFile(atPath: browser) else {
    fputs("Konfigurasi tidak valid. Jalankan Install.command dan pilih browser yang terpasang.\n", stderr); exit(1)
}
if CommandLine.arguments.contains("--check-config") { print("Konfigurasi valid"); exit(0) }
signal(SIGPIPE, SIG_IGN)
let printLock = NSLock()
let clients = DispatchSemaphore(value: 8)
@Sendable func run(_ path: String, _ args: [String], timeout: Double = 45) throws -> String {
    let output = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    FileManager.default.createFile(atPath: output.path, contents: nil)
    defer { try? FileManager.default.removeItem(at: output) }
    let handle = try FileHandle(forWritingTo: output); defer { try? handle.close() }
    let process = Process(); process.executableURL = URL(fileURLWithPath: path); process.arguments = args
    var env = ProcessInfo.processInfo.environment; env["LC_ALL"] = "C"; process.environment = env
    process.standardOutput = handle; process.standardError = FileHandle.nullDevice
    let finished = DispatchSemaphore(value: 0); process.terminationHandler = { _ in finished.signal() }
    try process.run()
    if finished.wait(timeout: .now() + timeout) == .timedOut {
        process.terminate(); if finished.wait(timeout: .now() + 2) == .timedOut { kill(process.processIdentifier, SIGKILL) }
        throw NSError(domain: "Proses cetak timeout. Periksa antrean sebelum mengulang.", code: 1)
    }
    guard process.terminationStatus == 0 else { throw NSError(domain: "Program gagal (kode \(process.terminationStatus)). Periksa printer dan browser.", code: 2) }
    return String(data: (try? Data(contentsOf: output)) ?? Data(), encoding: .utf8) ?? ""
}
@Sendable func printerNames() throws -> [String] {
    let text: String
    do { text = try run("/usr/bin/lpstat", ["-p"], timeout: 8) }
    catch { // CUPS returns 1 when no printer is installed.
        let defaults = try? run("/usr/bin/lpstat", ["-e"], timeout: 8)
        if defaults?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == true { return [] }
        throw error
    }
    return text.components(separatedBy: .newlines).compactMap { line in
        let words = line.split(separator: " "); return words.count > 1 && words[0] == "printer" ? String(words[1]) : nil
    }
}
@Sendable func respond(_ fd: Int32, _ status: Int, _ obj: [String:Any], _ origin: String?) {
    let data = (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{}".utf8)
    var h = "HTTP/1.1 \(status) Response\r\nContent-Type: application/json\r\nContent-Length: \(data.count)\r\nConnection: close\r\nCache-Control: no-store\r\n"
    if origin == allowedOrigin { h += "Access-Control-Allow-Origin: \(allowedOrigin)\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\n" }
    let response = Data((h + "\r\n").utf8) + data
    response.withUnsafeBytes { ptr in
        var sent = 0
        while sent < ptr.count { let n = Darwin.write(fd, ptr.baseAddress!.advanced(by: sent), ptr.count-sent); if n <= 0 { break }; sent += n }
    }
}
@Sendable func handle(_ fd: Int32) {
    defer { Darwin.close(fd) }
    var wait = timeval(tv_sec: 10, tv_usec: 0)
    setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &wait, socklen_t(MemoryLayout.size(ofValue: wait)))
    setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &wait, socklen_t(MemoryLayout.size(ofValue: wait)))
    var head = Data(); var byte: UInt8 = 0
    while head.count < 16384 { guard Darwin.read(fd, &byte, 1) == 1 else { return }; head.append(byte); if head.suffix(4) == Data("\r\n\r\n".utf8) { break } }
    guard head.suffix(4) == Data("\r\n\r\n".utf8), let text = String(data: head, encoding: .utf8) else { return }
    let lines = text.components(separatedBy: "\r\n"); let first = lines[0].split(separator: " ")
    guard first.count == 3 else { return }
    let method = String(first[0]), path = String(first[1]); var headers: [String:String] = [:]
    for line in lines.dropFirst() { if let p = line.firstIndex(of: ":") { let key = line[..<p].lowercased(); guard headers[key] == nil else { return }; headers[key] = String(line[line.index(after:p)...]).trimmingCharacters(in: .whitespaces) } }
    let origin = headers["origin"]
    guard headers["host"] == "127.0.0.1:\(port)", origin == nil || origin == allowedOrigin else { respond(fd,403,["error":"Alamat ERP tidak diizinkan. Jalankan pengaturan Agent."],nil); return }
    if method == "OPTIONS" { respond(fd,200,["ok":true],origin); return }
    guard headers["authorization"] == "Bearer \(token)" else { respond(fd,401,["error":"Token tidak cocok. Salin kembali token Agent."],origin); return }
    do {
        if method == "GET" && path == "/health" { respond(fd,200,["agent":"Budimas macOS","version":"1.0.0","capabilities":["raw","pdf","html"]],origin); return }
        if method == "GET" && path == "/printers" { respond(fd,200,["printers":try printerNames()],origin); return }
        guard method == "POST", ["/print/raw","/print/document","/print/html"].contains(path) else { respond(fd,404,["error":"Endpoint tidak ditemukan"],origin); return }
        guard headers["transfer-encoding"] == nil, let length = Int(headers["content-length"] ?? ""), length > 0, length <= 10_000_000 else { respond(fd,400,["error":"Ukuran dokumen tidak valid (maksimum 10 MB)"],origin); return }
        var body = Data(), buf = [UInt8](repeating: 0,count: 65536)
        while body.count < length { let n = Darwin.read(fd,&buf,min(buf.count,length-body.count)); guard n > 0 else { return }; body.append(contentsOf:buf[..<n]) }
        guard let obj = try JSONSerialization.jsonObject(with: body) as? [String:Any], let printer = obj["printer"] as? String, let copies = obj["copies"] as? Int, (1...10).contains(copies), try printerNames().contains(printer) else { respond(fd,400,["error":"Pilih printer terpasang dan salinan 1-10."],origin); return }
        guard printLock.try() else { respond(fd,409,["error":"Agent sedang mencetak. Tunggu hingga selesai."],origin); return }; defer { printLock.unlock() }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("budimas-" + UUID().uuidString)
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700]); defer {try? FileManager.default.removeItem(at:dir)}
        let file = dir.appendingPathComponent(path == "/print/raw" ? "document.raw" : "document.pdf")
        if path == "/print/html" {
            guard let html = obj["html"] as? String else { throw NSError(domain:"HTML tidak tersedia",code:1) }
            let source = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'none'\">" + html
            let htmlFile = dir.appendingPathComponent("document.html"); try source.write(to:htmlFile,atomically:true,encoding:.utf8)
            _ = try run(browser,["--headless","--disable-gpu","--no-first-run","--no-pdf-header-footer","--print-to-pdf-no-header","--user-data-dir="+dir.appendingPathComponent("profile").path,"--print-to-pdf="+file.path,htmlFile.absoluteString])
            guard FileManager.default.fileExists(atPath:file.path) else {throw NSError(domain:"PDF gagal dibuat",code:1)}
        } else {
            guard let encoded = obj["data"] as? String, let data = Data(base64Encoded:encoded), !data.isEmpty else {throw NSError(domain:"Data dokumen tidak valid",code:1)}
            if path == "/print/document" && ((obj["format"] as? String) != "pdf" || !data.starts(with:Data("%PDF-".utf8))) {throw NSError(domain:"Dokumen harus PDF",code:1)}
            try data.write(to:file)
        }
        var args = ["-d",printer,"-n",String(copies)]
        args += path == "/print/raw" ? ["-o","raw"] : ["-o","document-format=application/pdf"]
        args.append(file.path); let result = try run("/usr/bin/lp",args)
        respond(fd,200,["queued":true,"output":result],origin)
    } catch { respond(fd,400,["error":"\((error as NSError).domain). Periksa antrean sebelum mengulang cetak."],origin) }
}
let server = socket(AF_INET,SOCK_STREAM,0)
var reuse:Int32 = 1; setsockopt(server,SOL_SOCKET,SO_REUSEADDR,&reuse,socklen_t(MemoryLayout.size(ofValue:reuse)))
var address = sockaddr_in(); address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size); address.sin_family = sa_family_t(AF_INET); address.sin_port = port.bigEndian; address.sin_addr = in_addr(s_addr:in_addr_t(0x7f000001).bigEndian)
let bound = withUnsafePointer(to:&address) { $0.withMemoryRebound(to:sockaddr.self,capacity:1) { bind(server,$0,socklen_t(MemoryLayout<sockaddr_in>.size)) } }
guard bound == 0, listen(server,16) == 0 else {perror("Port Agent tidak tersedia");exit(1)}
print("Budimas Print Agent ready on 127.0.0.1:\(port)")
while true {let client = accept(server,nil,nil); if client >= 0 {if clients.wait(timeout:.now()) == .success {DispatchQueue.global().async {handle(client);clients.signal()}} else {Darwin.close(client)}}}
