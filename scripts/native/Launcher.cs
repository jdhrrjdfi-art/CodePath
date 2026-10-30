using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal static class Program {
    internal const string ManifestHash = "__MANIFEST_SHA256__";
    internal sealed class Entry { public Entry(){} public string path; public string sha256; public long bytes; }
    internal static string Hash(string file) { using(var stream=File.OpenRead(file)) using(var hash=SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(stream)).Replace("-", "").ToLowerInvariant(); }
    internal static void Verify(string root) {
        string manifest=Path.Combine(root,"MANIFEST.json");
        if(Hash(manifest)!=ManifestHash)throw new InvalidDataException("Package manifest changed");
        Entry[] entries=new JavaScriptSerializer().Deserialize<Entry[]>(File.ReadAllText(manifest));
        if(entries==null||entries.Length==0)throw new InvalidDataException("Empty package");
        string prefix=Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar;
        foreach(var entry in entries){string file=Path.GetFullPath(Path.Combine(root,entry.path));if(!file.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)||!File.Exists(file)||new FileInfo(file).Length!=entry.bytes||Hash(file)!=entry.sha256)throw new InvalidDataException("Package file changed");}
    }
    internal static bool Ready(string url) {
        try {
            var request=(HttpWebRequest)WebRequest.Create(url+"/native-health");request.Proxy=null;request.Timeout=1000;request.ReadWriteTimeout=1000;
            using(var response=request.GetResponse())using(var reader=new StreamReader(response.GetResponseStream())){
                var buffer=new char[4097];int count=reader.ReadBlock(buffer,0,buffer.Length);if(count==buffer.Length)return false;
                var value=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new string(buffer,0,count));
                return value.ContainsKey("app")&&(string)value["app"]=="CodePath"&&value.ContainsKey("buildId")&&(string)value["buildId"]==ManifestHash&&value.ContainsKey("ready")&&value["ready"] is bool&&(bool)value["ready"];
            }
        }catch{return false;}
    }
    internal static void WaitReady(OwnedRuntime runtime,string url) {for(int i=0;i<300;i++){if(runtime.Child.HasExited)throw new InvalidOperationException("Application process stopped: "+runtime.Diagnostics);if(Ready(url))return;Thread.Sleep(100);}throw new TimeoutException("Application startup timed out");}
    internal static void Open(string url) {Process.Start(new ProcessStartInfo(url){UseShellExecute=true});}
    [STAThread] private static int Main(string[] args) {
        bool silent=Array.IndexOf(args,"--verify-only")>=0||Array.IndexOf(args,"--smoke")>=0;
        try {
            string root=AppDomain.CurrentDomain.BaseDirectory;Verify(root);
            if(Array.IndexOf(args,"--verify-only")>=0)return 0;
            if(Array.IndexOf(args,"--smoke")>=0){using(var runtime=new OwnedRuntime(root,true)){WaitReady(runtime,"http://127.0.0.1:15173");}return 0;}
            string url="http://127.0.0.1:5173";if(Ready(url)){Open(url);return 0;}
            Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new MainWindow(root,url));return 0;
        }catch(Exception problem){if(silent)Console.Error.WriteLine(problem.GetType().Name+": "+problem.Message);else MessageBox.Show("Не удалось открыть CodePath. Проверь целостность папки приложения и закрой предыдущую версию, если она ещё работает.","CodePath",MessageBoxButtons.OK,MessageBoxIcon.Error);return 1;}
    }
}
internal sealed class MainWindow : Form {
    private OwnedRuntime runtime;
    internal MainWindow(string root,string url) {
        Text="CodePath";Size=new Size(410,180);MinimumSize=Size;StartPosition=FormStartPosition.CenterScreen;Font=new Font("Segoe UI",11);
        var status=new Label{Text="Открываем CodePath…",Dock=DockStyle.Top,Height=55,Padding=new Padding(16)};
        var actions=new FlowLayoutPanel{Dock=DockStyle.Bottom,Height=58,Padding=new Padding(10)};
        var open=new Button{Text="Открыть CodePath",AutoSize=true,Enabled=false};var exit=new Button{Text="Закрыть",AutoSize=true};actions.Controls.Add(open);actions.Controls.Add(exit);Controls.Add(status);Controls.Add(actions);
        open.Click+=delegate{Program.Open(url);};exit.Click+=delegate{Close();};FormClosed+=delegate{if(runtime!=null)runtime.Dispose();};
        Shown+=async delegate{try{runtime=new OwnedRuntime(root,false);await Task.Run(()=>Program.WaitReady(runtime,url));if(IsDisposed)return;status.Text="CodePath работает. Это окно можно свернуть.";open.Enabled=true;Program.Open(url);}catch{if(!IsDisposed)status.Text="Не удалось запустить CodePath. Возможно, другая версия уже открыта.";}};
    }
}
internal sealed class OwnedRuntime : IDisposable {
    private IntPtr job;internal Process Child;
    internal string Diagnostics="";
    [StructLayout(LayoutKind.Sequential)]private struct Basic{public long processTime,jobTime;public uint flags;public UIntPtr minimum,maximum;public uint active;public UIntPtr affinity;public uint priority,scheduling;}
    [StructLayout(LayoutKind.Sequential)]private struct Counters{public ulong readOps,writeOps,otherOps,readBytes,writeBytes,otherBytes;}
    [StructLayout(LayoutKind.Sequential)]private struct Limits{public Basic basic;public Counters counters;public UIntPtr processMemory,jobMemory,peakProcess,peakJob;}
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]private static extern IntPtr CreateJobObject(IntPtr attributes,string name);
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool SetInformationJobObject(IntPtr job,int type,ref Limits limits,uint size);
    [DllImport("kernel32.dll",SetLastError=true)]private static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
    [DllImport("kernel32.dll")]private static extern bool CloseHandle(IntPtr handle);
    internal OwnedRuntime(string root,bool smoke) {
        try{
            job=CreateJobObject(IntPtr.Zero,null);if(job==IntPtr.Zero)throw new Win32Exception();var limits=new Limits();limits.basic.flags=0x2000;
            if(!SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(typeof(Limits))))throw new Win32Exception();
            var start=new ProcessStartInfo(Path.Combine(root,"node.exe"),"\""+Path.Combine(root,"server","windows.mjs")+"\""){WorkingDirectory=root,UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardOutput=true,RedirectStandardError=true};
            start.EnvironmentVariables.Remove("NODE_OPTIONS");start.EnvironmentVariables.Remove("NODE_PATH");start.EnvironmentVariables["CODEPATH_NATIVE_SMOKE"]=smoke?"1":"0";
            if(smoke){string profile=Path.Combine(Path.GetTempPath(),"CodePath-smoke-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(profile);start.EnvironmentVariables["LOCALAPPDATA"]=profile;start.EnvironmentVariables["TUTOR_ENABLED"]="false";}
            Child=Process.Start(start);if(Child==null||!AssignProcessToJobObject(job,Child.Handle))throw new Win32Exception();Child.OutputDataReceived+=delegate{};Child.ErrorDataReceived+=delegate(object sender,DataReceivedEventArgs value){if(smoke&&value.Data!=null&&Diagnostics.Length<5000)Diagnostics+=value.Data+"\n";};Child.BeginOutputReadLine();Child.BeginErrorReadLine();
        }catch{if(Child!=null&&!Child.HasExited)Child.Kill();if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}throw;}
    }
    public void Dispose(){if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}if(Child!=null){Child.WaitForExit(3000);Child.Dispose();Child=null;}}
}
