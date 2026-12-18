using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class Program {
    internal const string ManifestHash="__MANIFEST_SHA256__";
    private sealed class Entry { public string path; public string sha256; public long bytes; }
    private static string Hash(string file){using(var stream=File.OpenRead(file))using(var hash=SHA256.Create())return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-","").ToLowerInvariant();}
    private static void Verify(string root){string manifest=Path.Combine(root,"MANIFEST.json");if(Hash(manifest)!=ManifestHash)throw new InvalidDataException("Package manifest changed");var entries=new JavaScriptSerializer().Deserialize<Entry[]>(File.ReadAllText(manifest));if(entries==null||entries.Length==0)throw new InvalidDataException("Empty package");string prefix=Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;foreach(var entry in entries){string file=Path.GetFullPath(Path.Combine(root,entry.path));if(!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||!File.Exists(file)||new FileInfo(file).Length!=entry.bytes||Hash(file)!=entry.sha256)throw new InvalidDataException("Package file changed: "+entry.path);}}
    private static bool Ready(string url){try{var request=(HttpWebRequest)WebRequest.Create(url+"/native-health");request.Proxy=null;request.Timeout=1000;using(var response=request.GetResponse())using(var reader=new StreamReader(response.GetResponseStream())){var data=new char[4097];int n=reader.ReadBlock(data,0,data.Length);if(n==data.Length)return false;var value=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new string(data,0,n));return value.ContainsKey("app")&&(string)value["app"]=="CodePath"&&value.ContainsKey("buildId")&&(string)value["buildId"]==ManifestHash&&value.ContainsKey("ready")&&value["ready"] is bool&&(bool)value["ready"];}}catch{return false;}}
    private static void WaitReady(OwnedRuntime runtime,string url){for(int i=0;i<300;i++){if(runtime.Child.HasExited)throw new InvalidOperationException("Application process stopped: "+runtime.Diagnostics);if(Ready(url))return;Thread.Sleep(100);}throw new TimeoutException("Application startup timed out");}
    private static Process StartWindow(string root,string url,bool smoke){string runtime=Path.Combine(root,"runtime"),dotnet=Path.Combine(runtime,"dotnet.exe"),dll=Path.Combine(root,"CodePath.UI.dll");if(!File.Exists(dotnet)||!File.Exists(dll))throw new FileNotFoundException("Application files are incomplete");var start=new ProcessStartInfo(dotnet,"\""+dll+"\" "+(smoke?"--smoke ":"")+"\""+url+"\""){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden};start.EnvironmentVariables["DOTNET_ROOT"]=runtime;start.EnvironmentVariables["DOTNET_MULTILEVEL_LOOKUP"]="0";return Process.Start(start);}
    private static int RunWindow(string root,bool smoke){
        string url=smoke?"http://127.0.0.1:15173":"http://127.0.0.1:5173";
        OwnedRuntime runtime=null;
        try {
            if(!Ready(url)){runtime=new OwnedRuntime(root,smoke);WaitReady(runtime,url);}
            using(var window=StartWindow(root,url,smoke)){
                if(smoke){
                    if(!window.WaitForExit(60000)){window.Kill();throw new TimeoutException("Embedded WebView2 smoke timed out");}
                    if(window.ExitCode!=0)throw new InvalidOperationException("Embedded WebView2 smoke failed with exit code "+window.ExitCode);
                }else window.WaitForExit();
            }
        }finally{if(runtime!=null)runtime.Dispose();}
        return 0;
    }
    [STAThread] private static int Main(string[] args){
        bool smoke=Array.IndexOf(args,"--smoke")>=0, verify=Array.IndexOf(args,"--verify-only")>=0;
        try {
            string root=AppDomain.CurrentDomain.BaseDirectory;Verify(root);
            if(verify)return 0;
            if(smoke)return RunWindow(root,true);
            // A second window must not borrow a backend whose lifetime belongs to the first window.
            using(var instance=InteractiveInstance.TryOpen(ManifestHash,Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData))){
                if(instance==null){MessageBox.Show("CodePath уже открыт. Переключись на его окно на панели задач.","CodePath",MessageBoxButtons.OK,MessageBoxIcon.Information);return 0;}
                return RunWindow(root,false);
            }
        }catch(Exception ex){
            if(smoke||verify){Console.Error.WriteLine(ex.GetType().Name+": "+ex.Message);return 1;}
            MessageBox.Show("Не удалось открыть CodePath. "+ex.Message,"CodePath",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;
        }
    }
}
internal static class InteractiveInstance {
    internal static IDisposable TryOpen(string buildId,string localProfile){
        string profile=Path.GetFullPath(localProfile).TrimEnd(Path.DirectorySeparatorChar,Path.AltDirectorySeparatorChar).ToUpperInvariant();
        string name;
        using(var hash=SHA256.Create()){
            byte[] digest=hash.ComputeHash(System.Text.Encoding.UTF8.GetBytes(buildId+"\0"+profile));
            name=@"Local\CodePath.Interactive."+BitConverter.ToString(digest).Replace("-","");
        }
        bool created;
        // Kernel object lifetime (including process exit), not thread ownership or a permanent lock file.
        var handle=new Mutex(false,name,out created);
        if(created)return handle;
        handle.Dispose();return null;
    }
}
internal sealed class OwnedRuntime : IDisposable {
    private IntPtr job;internal Process Child;internal string Diagnostics="";
    [StructLayout(LayoutKind.Sequential)]private struct Basic{public long processTime,jobTime;public uint flags;public UIntPtr minimum,maximum;public uint active;public UIntPtr affinity;public uint priority,scheduling;}
    [StructLayout(LayoutKind.Sequential)]private struct Counters{public ulong readOps,writeOps,otherOps,readBytes,writeBytes,otherBytes;}
    [StructLayout(LayoutKind.Sequential)]private struct Limits{public Basic basic;public Counters counters;public UIntPtr processMemory,jobMemory,peakProcess,peakJob;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool SetInformationJobObject(IntPtr job,int type,ref Limits limits,uint size);
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")]private static extern bool CloseHandle(IntPtr handle);
    internal OwnedRuntime(string root,bool smoke){try{job=CreateJobObject(IntPtr.Zero,null);if(job==IntPtr.Zero)throw new System.ComponentModel.Win32Exception();var limits=new Limits();limits.basic.flags=0x2000;if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(Limits))))throw new System.ComponentModel.Win32Exception();var start=new ProcessStartInfo(Path.Combine(root,"node.exe"),"\""+Path.Combine(root,"server","windows.mjs")+"\""){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true};start.EnvironmentVariables.Remove("NODE_OPTIONS");start.EnvironmentVariables.Remove("NODE_PATH");start.EnvironmentVariables["CODEPATH_NATIVE_SMOKE"]=smoke?"1":"0";if(smoke){string profile=Path.Combine(Path.GetTempPath(),"CodePath-smoke-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(profile);start.EnvironmentVariables["LOCALAPPDATA"]=profile;start.EnvironmentVariables["TUTOR_ENABLED"]="false";}Child=Process.Start(start);if(Child==null||!AssignProcessToJobObject(job,Child.Handle))throw new System.ComponentModel.Win32Exception();Child.ErrorDataReceived+=delegate(object s,DataReceivedEventArgs e){if(smoke&&e.Data!=null&&Diagnostics.Length<5000)Diagnostics+=e.Data+"\n";};Child.BeginOutputReadLine();Child.BeginErrorReadLine();}catch{if(Child!=null&&!Child.HasExited)Child.Kill();if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}throw;}}
    public void Dispose(){if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}if(Child!=null){Child.WaitForExit(3000);Child.Dispose();Child=null;}}
}
