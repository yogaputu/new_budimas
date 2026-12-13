using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using Microsoft.Win32;

public class InstalledBrowser {
 public string Name; public string Path;
 public override string ToString() { return Name; }
}
public static class BrowserDiscovery {
 static readonly string[] Executables={"msedge.exe","chrome.exe","brave.exe"};
 public static bool HasRuntime(string path) {
  try {
   if(String.IsNullOrWhiteSpace(path) || !File.Exists(path)) return false;
   string name=System.IO.Path.GetFileName(path).ToLowerInvariant();
   if(!Executables.Contains(name)) return false;
   string dir=System.IO.Path.GetDirectoryName(path), dll=name=="msedge.exe"?"msedge.dll":"chrome.dll";
   if(File.Exists(System.IO.Path.Combine(dir,dll))) return true;
   foreach(string child in Directory.GetDirectories(dir)) {
    Version v;
    if(Version.TryParse(System.IO.Path.GetFileName(child),out v) && File.Exists(System.IO.Path.Combine(child,dll))) return true;
   }
  } catch(IOException) {} catch(UnauthorizedAccessException) {} catch(ArgumentException) {}
  return false;
 }
 public static List<InstalledBrowser> Filter(IEnumerable<string> paths) {
  var result=new List<InstalledBrowser>();var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  foreach(var raw in paths) {
   if(String.IsNullOrWhiteSpace(raw)) continue;
   string path;
   try {path=System.IO.Path.GetFullPath(Environment.ExpandEnvironmentVariables(raw.Trim().Trim('"')));} catch {continue;}
   if(!seen.Add(path) || !HasRuntime(path)) continue;
   var name=System.IO.Path.GetFileName(path).ToLowerInvariant();
   result.Add(new InstalledBrowser {Path=path,Name=name=="msedge.exe"?"Microsoft Edge":name=="chrome.exe"?"Google Chrome":"Brave"});
  }
  return result.OrderBy(b=>b.Name=="Microsoft Edge"?0:b.Name=="Google Chrome"?1:2).ThenBy(b=>b.Path,StringComparer.OrdinalIgnoreCase).ToList();
 }
 public static List<InstalledBrowser> Find() {
  var candidates=new List<string>();
  foreach(var root in new[]{Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)}) {
   if(String.IsNullOrEmpty(root)) continue;
   foreach(var relative in new[]{@"Microsoft\Edge\Application\msedge.exe",@"Google\Chrome\Application\chrome.exe",@"BraveSoftware\Brave-Browser\Application\brave.exe"}) candidates.Add(System.IO.Path.Combine(root,relative));
  }
  foreach(var hive in new[]{RegistryHive.CurrentUser,RegistryHive.LocalMachine}) foreach(var view in new[]{RegistryView.Registry32,RegistryView.Registry64}) {
   try {using(var registry=RegistryKey.OpenBaseKey(hive,view)) foreach(var exe in Executables) {
    using(var key=registry.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\"+exe)) if(key!=null) candidates.Add(key.GetValue(null) as string);
   }} catch(System.Security.SecurityException) {} catch(UnauthorizedAccessException) {} catch(IOException) {} catch(ArgumentException) {}
  }
  // Saved arbitrary paths and Downloads are deliberately not discovery sources.
  return Filter(candidates);
 }
}
