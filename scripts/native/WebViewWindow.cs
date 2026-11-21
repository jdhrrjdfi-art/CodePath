using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal static class WebViewProgram {
    [STAThread] private static int Main(string[] args){Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);bool smoke=args.Length>0&&args[0]=="--smoke";string url=args.Length>(smoke?1:0)?args[smoke?1:0]:"http://127.0.0.1:5173";var form=new WebViewWindow(url,smoke);Application.Run(form);return form.Success?0:1;}
}
internal sealed class WebViewWindow : Form {
    private readonly WebView2 view;private readonly string url;private readonly bool smoke;private bool success;internal bool Success{get{return success;}}
    internal WebViewWindow(string target,bool smokeMode){url=target;smoke=smokeMode;Text="CodePath";Size=new Size(1440,920);MinimumSize=new Size(960,640);StartPosition=FormStartPosition.CenterScreen;view=new WebView2{Dock=DockStyle.Fill};Controls.Add(view);Shown+=async delegate{await Initialize();};}
    private async Task Initialize(){try{string profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CodePath","WebView2Profile");if(smoke)profile=Path.Combine(Path.GetTempPath(),"CodePath-webview-smoke-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(profile);var environment=await CoreWebView2Environment.CreateAsync(null,profile,null);await view.EnsureCoreWebView2Async(environment);view.CoreWebView2.Settings.AreDevToolsEnabled=false;view.CoreWebView2.Settings.IsStatusBarEnabled=false;view.CoreWebView2.DocumentTitleChanged+=delegate{if(!IsDisposed&&!smoke&&!String.IsNullOrWhiteSpace(view.CoreWebView2.DocumentTitle))Text=view.CoreWebView2.DocumentTitle;};view.CoreWebView2.NewWindowRequested+=delegate(object sender,CoreWebView2NewWindowRequestedEventArgs eventArgs){eventArgs.Handled=true;try{var uri=new Uri(eventArgs.Uri);if(uri.Scheme==Uri.UriSchemeHttp||uri.Scheme==Uri.UriSchemeHttps)Process.Start(new ProcessStartInfo(eventArgs.Uri){UseShellExecute=true});}catch{}};view.CoreWebView2.NavigationCompleted+=delegate(object sender,CoreWebView2NavigationCompletedEventArgs eventArgs){if(eventArgs.IsSuccess&&!String.IsNullOrWhiteSpace(view.CoreWebView2.DocumentTitle)){success=true;if(smoke)Close();}else if(smoke)Close();};view.CoreWebView2.Navigate(url);}catch(Exception error){if(smoke)Console.Error.WriteLine(error.GetType().Name+": "+error.Message);else MessageBox.Show(this,Message(error),"CodePath",MessageBoxButtons.OK,MessageBoxIcon.Error);Close();}}
    private static string Message(Exception error){string version="";try{version=CoreWebView2Environment.GetAvailableBrowserVersionString();}catch{}if(String.IsNullOrWhiteSpace(version))return "Для CodePath нужен Microsoft Edge WebView2 Runtime. Google Chrome устанавливать не нужно. Установи WebView2 Runtime и открой приложение снова.";return "Не удалось открыть встроенное окно CodePath.\n\n"+error.Message;}
}
