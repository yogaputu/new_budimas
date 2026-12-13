using System;
using System.IO;
using System.Net;
using System.Diagnostics;
using System.Security.Cryptography;

public static class PdfInstaller {
 public static string Suffix(string architecture,bool os64) {
  return String.Equals(architecture,"ARM64",StringComparison.OrdinalIgnoreCase)?"-arm64":os64?"-64":"";
 }
 public static string ExpectedHash(string suffix) {
  switch(suffix) {
   case "":return "e232308a77e2293bafe4ac4079ddb8ef00ca10de43b9477ca55f17a03419770b";
   case "-64":return "1eee71cccd2ea6e94d5bcea54ee2f759844da3e1a0ee2f6045035b1d17b94381";
   case "-arm64":return "758e6e870ffeb87ea44f4424f47043578ca35462cf026f43f6ff9fd334b3d0fa";
   default:throw new ArgumentException("Arsitektur tidak didukung.");
  }
 }
 public static void Verify(string file,string expected) {
  using(var stream=File.OpenRead(file)) using(var hash=SHA256.Create()) {
   string actual=BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
   if(!String.Equals(actual,expected,StringComparison.OrdinalIgnoreCase)) throw new Exception("Checksum installer tidak cocok. File tidak dijalankan; coba unduh ulang.");
  }
 }
 public static void Install() {
  if(PdfDiscovery.Find().Count>0) return;
  string architecture=Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE");
  string suffix=Suffix(architecture,Environment.Is64BitOperatingSystem);
  string name="SumatraPDF-3.6.1"+suffix+"-install.exe";
  string url="https://files.sumatrapdfreader.org/software/sumatrapdf/rel/3.6.1/"+name;
  string dir=Path.Combine(Path.GetTempPath(),"BudimasSumatra-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
  try {
   string file=Path.Combine(dir,name);
   ServicePointManager.SecurityProtocol|=(SecurityProtocolType)3072; // TLS 1.2, including .NET 4.
   var req=(HttpWebRequest)WebRequest.Create(url);req.Timeout=30000;req.ReadWriteTimeout=30000;req.AllowAutoRedirect=false;req.UserAgent="BudimasPrintAgent/1.3.0";
   var clock=Stopwatch.StartNew();
   using(var response=(HttpWebResponse)req.GetResponse()) {
    if(response.StatusCode!=HttpStatusCode.OK) throw new Exception("Unduhan installer gagal.");
    using(var input=response.GetResponseStream()) using(var output=File.Create(file)) {
     byte[] buffer=new byte[65536];int count;long total=0;
     while((count=input.Read(buffer,0,buffer.Length))>0) {
      total+=count;if(total>30000000 || clock.ElapsedMilliseconds>180000) throw new Exception("Unduhan terlalu besar atau melewati batas waktu. Coba lagi.");
      output.Write(buffer,0,count);
     }
    }
   }
   Verify(file,ExpectedHash(suffix));
   // Another setup may have completed during the download. Never replace an existing installation.
   if(PdfDiscovery.Find().Count>0) return;
   using(var process=Process.Start(new ProcessStartInfo(file,"-install -silent") {UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=dir})) {
    if(!process.WaitForExit(120000)) {
     try {process.Kill();} catch {}
     throw new Exception("Pemasangan melewati batas waktu. Periksa instalasi SumatraPDF sebelum mencoba lagi.");
    }
    if(process.ExitCode!=0) throw new Exception("Installer SumatraPDF gagal (kode "+process.ExitCode+"). Periksa izin instalasi Windows.");
   }
   if(PdfDiscovery.Find().Count==0) throw new Exception("Installer selesai, tetapi SumatraPDF belum terdeteksi. Klik Cari ulang atau periksa instalasi Windows.");
  } finally {try {Directory.Delete(dir,true);} catch {}}
 }
}
