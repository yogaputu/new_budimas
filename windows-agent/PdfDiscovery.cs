using System;
using System.IO;
using System.Linq;
using System.Diagnostics;
using System.Collections.Generic;
using Microsoft.Win32;

public class InstalledPdf {
 public string Path; public string Version;
 public override string ToString() {return "SumatraPDF "+Version;}
}
public static class PdfDiscovery {
 public static bool Matches(string path,string product,string original) {
  return String.Equals(System.IO.Path.GetFileName(path),"SumatraPDF.exe",StringComparison.OrdinalIgnoreCase)
   && String.Equals(product,"SumatraPDF",StringComparison.OrdinalIgnoreCase)
   && (String.IsNullOrWhiteSpace(original) || String.Equals(original,"SumatraPDF.exe",StringComparison.OrdinalIgnoreCase));
 }
 public static List<InstalledPdf> Filter(IEnumerable<string> paths) {
  var result=new List<InstalledPdf>();var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  foreach(var raw in paths) try {
   if(String.IsNullOrWhiteSpace(raw)) continue;
   string path=System.IO.Path.GetFullPath(Environment.ExpandEnvironmentVariables(raw.Trim().Trim('"')));
   if(!seen.Add(path) || !File.Exists(path)) continue;
   var info=FileVersionInfo.GetVersionInfo(path);
   if(!Matches(path,info.ProductName,info.OriginalFilename)) continue;
   result.Add(new InstalledPdf {Path=path,Version=info.FileVersion});
  } catch(IOException) {} catch(UnauthorizedAccessException) {} catch(ArgumentException) {}
  return result;
 }
 public static List<InstalledPdf> Find() {
  var paths=new List<string>();
  foreach(var root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)}) {
   if(!String.IsNullOrEmpty(root)) paths.Add(System.IO.Path.Combine(root,@"SumatraPDF\SumatraPDF.exe"));
  }
  foreach(var hive in new[]{RegistryHive.CurrentUser,RegistryHive.LocalMachine}) foreach(var view in new[]{RegistryView.Registry32,RegistryView.Registry64}) try {
   using(var registry=RegistryKey.OpenBaseKey(hive,view)) {
    using(var key=registry.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\SumatraPDF.exe")) if(key!=null) paths.Add(key.GetValue(null) as string);
    using(var key=registry.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\SumatraPDF")) if(key!=null) {
     string location=key.GetValue("InstallLocation") as string;
     if(!String.IsNullOrWhiteSpace(location)) paths.Add(System.IO.Path.Combine(location,"SumatraPDF.exe"));
    }
   }
  } catch(System.Security.SecurityException) {} catch(UnauthorizedAccessException) {} catch(IOException) {} catch(ArgumentException) {}
  return Filter(paths);
 }
}
