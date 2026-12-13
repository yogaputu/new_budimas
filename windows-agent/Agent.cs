using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Collections.Generic;
using System.Threading;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Printing;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Xml.Serialization;
using System.Security.Cryptography;
using System.Runtime.InteropServices;
using Microsoft.Win32;

public class Settings { public string Origin; public string Token; public string Browser; public string Pdf; }
static class Agent {
 static readonly string Folder=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"BudimasPrintAgent");
 static readonly string Config=Path.Combine(Folder,"settings.xml");
 static Settings cfg; static NotifyIcon tray; static TcpListener listener;
 static readonly object PrintGate=new object();
 static readonly Semaphore Clients=new Semaphore(8,8);
 static JavaScriptSerializer Json() { return new JavaScriptSerializer { MaxJsonLength=12000000 }; }
 [STAThread] static void Main(string[] args) {
  Application.EnableVisualStyles(); Directory.CreateDirectory(Folder);
  try { if(File.Exists(Config)) using(var f=File.OpenRead(Config)) cfg=(Settings)new XmlSerializer(typeof(Settings)).Deserialize(f); } catch { }
  if(cfg==null || String.IsNullOrEmpty(cfg.Origin) || String.IsNullOrEmpty(cfg.Token) || cfg.Token.Length<24 || args.Contains("--setup")) { if(!Setup()) return; }
  bool created; var mutex=new Mutex(true,"Local\\BudimasPrintAgent",out created);
  if(!created) { MessageBox.Show("Agent sudah berjalan. Gunakan ikon printer di dekat jam untuk pengaturan."); return; }
  try { listener=new TcpListener(IPAddress.Loopback,18181); listener.Start(); } catch(Exception e) { MessageBox.Show("Port 18181 tidak tersedia: "+e.Message); return; }
  var menu=new ContextMenuStrip(); menu.Items.Add("Salin token",null,delegate { Clipboard.SetText(cfg.Token); });
  menu.Items.Add("Pengaturan",null,delegate { Setup(); });
  menu.Items.Add("Petunjuk",null,delegate { Process.Start("notepad.exe", "\""+Path.Combine(Folder,"PETUNJUK.txt")+"\""); }); menu.Items.Add("Keluar",null,delegate { Application.Exit(); });
  tray=new NotifyIcon { Icon=SystemIcons.Application,Text="Budimas Print Agent",ContextMenuStrip=menu,Visible=true };
  var thread=new Thread(Serve); thread.IsBackground=true; thread.Start(); Application.Run(); tray.Dispose(); listener.Stop(); mutex.Dispose();
 }
 static string Locate(string relative) { foreach(var root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)}) { var p=Path.Combine(root,relative); if(File.Exists(p)) return p; } return ""; }
 static bool Setup() {
  var old=cfg; var s=cfg ?? new Settings {Origin="https://erp.budimas.swakarya.my.id:9092",Pdf=Locate(@"SumatraPDF\SumatraPDF.exe")};
  if(String.IsNullOrEmpty(s.Token)) {var bytes=new byte[32];using(var rng=RandomNumberGenerator.Create()) rng.GetBytes(bytes);s.Token=Convert.ToBase64String(bytes);}
  using(var form=new Form {Text="Budimas Print Agent 1.3.0 - browser & PDF otomatis",Width=720,Height=510,StartPosition=FormStartPosition.CenterScreen}) {
   form.Controls.Add(new Label {Text="Alamat ERP (origin, tanpa path)",Left=15,Top=15,Width=650});
   var origin=new TextBox {Text=s.Origin,Left=15,Top=38,Width=665};form.Controls.Add(origin);
   form.Controls.Add(new Label {Text="Browser terpasang untuk faktur (terdeteksi otomatis)",Left=15,Top=80,Width=650});
   var browsers=new ComboBox {Left=15,Top=103,Width=540,DropDownStyle=ComboBoxStyle.DropDownList};form.Controls.Add(browsers);
   var refresh=new Button {Text="Cari ulang",Left=565,Top=101,Width=115};form.Controls.Add(refresh);
   var location=new Label {Left=15,Top=133,Width=665,Height=48,AutoEllipsis=true};form.Controls.Add(location);
   form.Controls.Add(new Label {Text="SumatraPDF terpasang (terdeteksi otomatis)",Left=15,Top=188,Width=650});
   var pdf=new ComboBox {Left=15,Top=211,Width=540,DropDownStyle=ComboBoxStyle.DropDownList};form.Controls.Add(pdf);
   var refreshPdf=new Button {Text="Cari ulang",Left=565,Top=209,Width=115};form.Controls.Add(refreshPdf);
   var pdfLocation=new Label {Left=15,Top=241,Width=665,Height=48,AutoEllipsis=true};form.Controls.Add(pdfLocation);
   var status=new Label {Left=15,Top=295,Width=665,Height=45,Text="Browser diperiksa dengan membuat PDF percobaan, tanpa mencetak kertas."};form.Controls.Add(status);
   var save=new Button {Text="Periksa, simpan & salin token",Left=15,Top=355,Width=270};form.Controls.Add(save);
   form.Controls.Add(new Label {Text="Otomatis aktif saat login Windows.",Left=300,Top=362,Width=380});
   var installPdf=new Button {Text="Pasang SumatraPDF / Coba lagi",Left=15,Top=400,Width=270};form.Controls.Add(installPdf);
   bool installing=false;
   form.FormClosing+=delegate(object sender,FormClosingEventArgs e) {if(installing) e.Cancel=true;};
   pdf.SelectedIndexChanged+=delegate {var selected=pdf.SelectedItem as InstalledPdf;pdfLocation.Text=selected==null?"":selected.Path;};
   Action scanPdf=delegate {
    var previous=pdf.SelectedItem as InstalledPdf;string preferred=previous==null?s.Pdf:previous.Path;
    var found=PdfDiscovery.Find();pdf.Items.Clear();foreach(var item in found) pdf.Items.Add(item);
    var chosen=found.FirstOrDefault(x=>String.Equals(x.Path,preferred,StringComparison.OrdinalIgnoreCase)) ?? found.FirstOrDefault();
    if(chosen!=null) pdf.SelectedItem=chosen;
    else pdfLocation.Text="SumatraPDF belum ditemukan. Agent akan mengunduh dan memasang SumatraPDF resmi untuk akun Windows ini. Perlu koneksi internet.";
    save.Enabled=chosen!=null && browsers.SelectedItem!=null;
   };
   refreshPdf.Click+=delegate {scanPdf();};
   browsers.SelectedIndexChanged+=delegate {var selected=browsers.SelectedItem as InstalledBrowser;location.Text=selected==null?"":selected.Path;};
   Action scan=delegate {
    var previous=browsers.SelectedItem as InstalledBrowser;string preferred=previous==null?s.Browser:previous.Path;
    var found=BrowserDiscovery.Find();browsers.Items.Clear();foreach(var item in found) browsers.Items.Add(item);
    var chosen=found.FirstOrDefault(x=>String.Equals(x.Path,preferred,StringComparison.OrdinalIgnoreCase)) ?? found.FirstOrDefault();
    if(chosen!=null) browsers.SelectedItem=chosen;
    save.Enabled=chosen!=null && pdf.SelectedItem!=null;
    if(chosen==null) location.Text="Browser lengkap belum ditemukan. Pasang Edge, Chrome, atau Brave melalui installer resminya, lalu Cari ulang. Jangan menyalin file .exe saja.";
   };
   refresh.Click+=delegate {scan();};scan();scanPdf();
   Action install=delegate {
    if(installing || PdfDiscovery.Find().Count>0) {scanPdf();return;}
    installing=true;save.Enabled=false;installPdf.Enabled=false;refresh.Enabled=false;refreshPdf.Enabled=false;
    status.Text="Mengunduh dan memasang SumatraPDF resmi... Tunggu sampai selesai.";
    var worker=new System.ComponentModel.BackgroundWorker();
    worker.DoWork+=delegate {PdfInstaller.Install();};
    worker.RunWorkerCompleted+=delegate(object sender,System.ComponentModel.RunWorkerCompletedEventArgs e) {
     installing=false;refresh.Enabled=true;refreshPdf.Enabled=true;scanPdf();installPdf.Enabled=pdf.SelectedItem==null;
     status.Text=e.Error==null?"SumatraPDF siap. Lanjutkan Periksa, simpan & salin token.":"Pemasangan gagal. Periksa internet/izin Windows lalu klik Coba lagi.";
     if(e.Error!=null) MessageBox.Show(e.Error.Message,"SumatraPDF belum siap");worker.Dispose();
    };
    worker.RunWorkerAsync();
   };
   installPdf.Click+=delegate {install();};
   form.Shown+=delegate {installPdf.Enabled=pdf.SelectedItem==null;if(pdf.SelectedItem==null) install();};
   save.Click+=delegate {
    Uri u;if(!Uri.TryCreate(origin.Text.Trim(),UriKind.Absolute,out u) || (u.Scheme!="http" && u.Scheme!="https") || u.AbsolutePath!="/" || u.Query!="" || u.Fragment!="" || u.UserInfo!="") {MessageBox.Show("Isi alamat ERP tanpa path.");return;}
    var selected=browsers.SelectedItem as InstalledBrowser;
    if(selected==null || !BrowserDiscovery.Find().Any(x=>String.Equals(x.Path,selected.Path,StringComparison.OrdinalIgnoreCase))) {MessageBox.Show("Browser tidak lagi terpasang lengkap. Klik Cari ulang.");return;}
    var selectedPdf=pdf.SelectedItem as InstalledPdf;
    if(selectedPdf==null || !PdfDiscovery.Find().Any(x=>String.Equals(x.Path,selectedPdf.Path,StringComparison.OrdinalIgnoreCase))) {MessageBox.Show("SumatraPDF tidak lagi terdeteksi. Klik Cari ulang.");return;}
    save.Enabled=false;refresh.Enabled=false;refreshPdf.Enabled=false;form.UseWaitCursor=true;status.Text="Memeriksa "+selected.Name+"... Tidak ada kertas yang dicetak.";form.Refresh();
    try {
     CheckBrowser(selected.Path);
     var next=new Settings {Origin=u.GetLeftPart(UriPartial.Authority),Token=s.Token,Browser=selected.Path,Pdf=selectedPdf.Path};
     using(var f=File.Create(Config)) new XmlSerializer(typeof(Settings)).Serialize(f,next);
     cfg=next;
     using(var key=Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run")) key.SetValue("BudimasPrintAgent","\""+Application.ExecutablePath+"\"");
     Clipboard.SetText(cfg.Token);form.DialogResult=DialogResult.OK;form.Close();
    } catch(Exception e) {status.Text="Pemeriksaan gagal. Pengaturan sebelumnya tetap. Pilih browser lain atau perbaiki instalasinya.";MessageBox.Show(e.Message,"Browser belum siap");}
    finally {form.UseWaitCursor=false;save.Enabled=true;refresh.Enabled=true;refreshPdf.Enabled=true;}
   };
   return form.ShowDialog()==DialogResult.OK || old!=null;
  }
 }
 static void CheckBrowser(string browser) {
  var dir=Path.Combine(Folder,"checks",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
  try {
   var html=Path.Combine(dir,"test.html");var pdf=Path.Combine(dir,"test.pdf");
   File.WriteAllText(html,"<!doctype html><meta charset='utf-8'><title>Budimas</title><p>Budimas browser check</p>");
   RenderHtml(browser,html,pdf,dir);
   var data=File.ReadAllBytes(pdf);
   if(data.Length<5 || Encoding.ASCII.GetString(data,0,5)!="%PDF-") throw new Exception("Browser tidak menghasilkan PDF yang valid.");
  } finally {try {Directory.Delete(dir,true);} catch {}}
 }
 static void RenderHtml(string browser,string file,string pdf,string dir) {
  Run(browser,"--headless --disable-gpu --no-first-run --no-pdf-header-footer --print-to-pdf-no-header --user-data-dir="+Quote(Path.Combine(dir,"profile"))+" --print-to-pdf="+Quote(pdf)+" "+Quote(new Uri(file).AbsoluteUri));
  if(!File.Exists(pdf) || new FileInfo(pdf).Length==0) throw new Exception("Browser "+Path.GetFileName(browser)+" tidak berhasil membuat PDF. Periksa instalasi browser.");
 }
 static void Serve() {
  while(true) {
   TcpClient client;
   try { client=listener.AcceptTcpClient(); } catch { return; }
   if(!Clients.WaitOne(0)) { client.Close(); continue; }
   ThreadPool.QueueUserWorkItem(delegate {
    try { using(client) {client.ReceiveTimeout=10000;client.SendTimeout=10000;Handle(client.GetStream());} }
    catch(Exception e) { try { File.AppendAllText(Path.Combine(Folder,"agent.log"),DateTime.Now.ToString("s")+" "+e.GetType().Name+Environment.NewLine); } catch {} }
    finally {Clients.Release();}
   });
  }
 }
 static void Reply(Stream stream,int code,object body,string origin) {
  var data=Encoding.UTF8.GetBytes(Json().Serialize(body)); var h="HTTP/1.1 "+code+" Response\r\nConnection: close\r\nContent-Type: application/json\r\nCache-Control: no-store\r\nContent-Length: "+data.Length+"\r\n";
  if(origin==cfg.Origin) h+="Access-Control-Allow-Origin: "+origin+"\r\nVary: Origin\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Authorization, Content-Type\r\nAccess-Control-Allow-Private-Network: true\r\n";
  var bytes=Encoding.ASCII.GetBytes(h+"\r\n"); stream.Write(bytes,0,bytes.Length); stream.Write(data,0,data.Length);
 }
 static void Handle(Stream stream) {
  var header=new List<byte>(); int b; while(header.Count<16384 && (b=stream.ReadByte())>=0) {header.Add((byte)b); int n=header.Count; if(n>=4 && header[n-4]==13 && header[n-3]==10 && header[n-2]==13 && header[n-1]==10) break;}
  var lines=Encoding.ASCII.GetString(header.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None); var first=lines[0].Split(' '); if(first.Length!=3) return;
  var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase); foreach(var line in lines.Skip(1)) {int p=line.IndexOf(':'); if(p>0) {var k=line.Substring(0,p); if(headers.ContainsKey(k)) return; headers[k]=line.Substring(p+1).Trim();}}
  string origin=headers.ContainsKey("Origin")?headers["Origin"]:"";
  if(!headers.ContainsKey("Host") || headers["Host"]!="127.0.0.1:18181" || (origin!="" && origin!=cfg.Origin)) { Reply(stream,403,new {error="Alamat ERP tidak diizinkan. Periksa pengaturan Agent."},""); return; }
  if(first[0]=="OPTIONS") {Reply(stream,200,new {ok=true},origin); return;}
  if(!headers.ContainsKey("Authorization") || headers["Authorization"]!="Bearer "+cfg.Token) {Reply(stream,401,new {error="Token tidak cocok. Salin token dari ikon Agent."},origin);return;}
  try {
   if(first[0]=="GET" && first[1]=="/health") {Reply(stream,200,new {agent="Budimas Windows",version="1.3.0",capabilities=new[]{"raw","pdf","html"}},origin);return;}
   if(first[0]=="GET" && first[1]=="/printers") {Reply(stream,200,new {printers=PrinterSettings.InstalledPrinters.Cast<string>().ToArray()},origin);return;}
   if(first[0]!="POST" || !new[]{"/print/raw","/print/document","/print/html"}.Contains(first[1])) {Reply(stream,404,new {error="Endpoint tidak ditemukan"},origin);return;}
   int len; if(headers.ContainsKey("Transfer-Encoding") || !headers.ContainsKey("Content-Length") || !Int32.TryParse(headers["Content-Length"],out len) || len<1 || len>10000000) throw new Exception("Ukuran dokumen tidak valid (maksimum 10 MB).");
   var bytes=new byte[len]; int offset=0; while(offset<len) {int n=stream.Read(bytes,offset,len-offset);if(n==0) throw new Exception("Dokumen tidak lengkap.");offset+=n;}
   var req=Json().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(bytes)); string printer=Convert.ToString(req["printer"]);
   if(!PrinterSettings.InstalledPrinters.Cast<string>().Contains(printer)) throw new Exception("Printer tidak terpasang.");
   if(!(req["copies"] is int)) throw new Exception("Salinan harus bilangan bulat."); int copies=(int)req["copies"]; if(copies<1 || copies>10) throw new Exception("Salinan harus 1-10.");
   if(!Monitor.TryEnter(PrintGate)) throw new Exception("Agent sedang memproses cetakan lain. Tunggu hingga selesai.");
   try {
   if(first[1]=="/print/raw") { var raw=Convert.FromBase64String(Convert.ToString(req["data"])); for(int i=0;i<copies;i++) Raw.Print(printer,raw); }
   else PrintDocument(req,printer,copies,first[1]=="/print/html");
   } finally {Monitor.Exit(PrintGate);}
   Reply(stream,200,new {queued=true,message="Dikirim ke spooler. Periksa hasil fisik printer."},origin);
  } catch(Exception e) {Reply(stream,400,new {error=e.Message+" Jangan ulang cetak sebelum memeriksa antrean printer."},origin);}
 }
 static string Quote(string s) { if(s.Contains("\"") || s.Contains("\r") || s.Contains("\n")) throw new Exception("Argumen tidak valid"); return "\""+s+"\""; }
 static void Run(string exe,string args) {
  try {using(var p=Process.Start(new ProcessStartInfo(exe,args) {UseShellExecute=false,CreateNoWindow=true})) {if(!p.WaitForExit(45000)) {p.Kill();throw new Exception("Program "+Path.GetFileName(exe)+" timeout.");} if(p.ExitCode!=0) throw new Exception("Program "+Path.GetFileName(exe)+" gagal, kode "+p.ExitCode);}}
  catch(System.ComponentModel.Win32Exception e) {throw new Exception("Tidak dapat menjalankan "+Path.GetFileName(exe)+" di "+exe+" (Windows "+e.NativeErrorCode+"). Perbaiki instalasi program atau pilih browser terpasang lain melalui Pengaturan Agent. "+e.Message);}
 }
 static void PrintDocument(Dictionary<string,object> req,string printer,int copies,bool html) {
  var dir=Path.Combine(Folder,"jobs",Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
  try { var pdf=Path.Combine(dir,"document.pdf"); if(html) {
    var file=Path.Combine(dir,"document.html"); var source=Convert.ToString(req["html"]);
    // CSP blocks scripts, network and local-file assets. Inline styles/data images are sufficient for prepared invoices.
    source="<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; script-src 'none'\">"+source;
    File.WriteAllText(file,source,Encoding.UTF8);
    if(!BrowserDiscovery.Find().Any(x=>String.Equals(x.Path,cfg.Browser,StringComparison.OrdinalIgnoreCase))) throw new Exception("Browser yang tersimpan bukan instalasi lengkap yang terdeteksi. Buka Pengaturan Agent untuk memilih browser & PDF otomatis.");
    RenderHtml(cfg.Browser,file,pdf,dir);
   } else { if(Convert.ToString(req["format"])!="pdf") throw new Exception("Format harus PDF."); var data=Convert.FromBase64String(Convert.ToString(req["data"])); if(data.Length<5 || Encoding.ASCII.GetString(data,0,5)!="%PDF-") throw new Exception("Dokumen bukan PDF."); File.WriteAllBytes(pdf,data); }
   if(!File.Exists(pdf) || new FileInfo(pdf).Length==0) throw new Exception("PDF tidak berhasil dibuat.");
   if(!PdfDiscovery.Find().Any(x=>String.Equals(x.Path,cfg.Pdf,StringComparison.OrdinalIgnoreCase))) throw new Exception("SumatraPDF tersimpan tidak terdeteksi. Buka Pengaturan Agent dan pilih instalasi otomatis.");
   Run(cfg.Pdf,"-silent -print-to "+Quote(printer)+" -print-settings "+Quote(copies+"x,noscale")+" "+Quote(pdf));
  } finally {try {Directory.Delete(dir,true);} catch {}}
 }
}
static class Raw {
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public class Doc { [MarshalAs(UnmanagedType.LPWStr)] public string Name="Budimas"; [MarshalAs(UnmanagedType.LPWStr)] public string Output=null; [MarshalAs(UnmanagedType.LPWStr)] public string Type="RAW"; }
 [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool OpenPrinter(string name,out IntPtr handle,IntPtr defaults);
 [DllImport("winspool.drv",CharSet=CharSet.Unicode,SetLastError=true)] static extern int StartDocPrinter(IntPtr h,int level,[In] Doc d);
 [DllImport("winspool.drv",SetLastError=true)] static extern bool WritePrinter(IntPtr h,byte[] bytes,int count,out int written);
 [DllImport("winspool.drv")] static extern bool EndDocPrinter(IntPtr h);
 [DllImport("winspool.drv")] static extern bool ClosePrinter(IntPtr h);
 public static void Print(string name,byte[] data) {IntPtr h;if(!OpenPrinter(name,out h,IntPtr.Zero)) throw new Exception("Printer tidak dapat dibuka.");try {if(StartDocPrinter(h,1,new Doc())==0) throw new Exception("Spooler menolak dokumen.");try {int written;if(!WritePrinter(h,data,data.Length,out written) || written!=data.Length) throw new Exception("Data cetak tidak terkirim lengkap.");}finally{EndDocPrinter(h);}}finally{ClosePrinter(h);}}
}
