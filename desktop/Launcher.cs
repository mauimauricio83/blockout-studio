// Blockout Studio for Windows. The whole program, browser engine included, is packed inside this .exe.
// The first launch unpacks it to %LOCALAPPDATA%\Blockout Studio; later launches just start it.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Blockout Studio")]
[assembly: AssemblyProduct("Blockout Studio")]
[assembly: AssemblyVersion("1.2.0.0")]

static class Launcher {
  const string Name = "Blockout Studio";
  static Stream Res(string n) { return Assembly.GetExecutingAssembly().GetManifestResourceStream(n); }

  static void Unpack(string dir) {
    var tmp = dir + ".tmp"; if (Directory.Exists(tmp)) Directory.Delete(tmp, true);
    using (var z = new ZipArchive(Res("app.zip"), ZipArchiveMode.Read)) z.ExtractToDirectory(tmp);
    Directory.Move(tmp, dir); // only a complete copy ever gets the real name
  }

  static void UnpackWithSplash(string dir) {
    var f = new Form { Text = Name, FormBorderStyle = FormBorderStyle.FixedDialog, ControlBox = false, StartPosition = FormStartPosition.CenterScreen, ClientSize = new Size(360, 90), BackColor = Color.FromArgb(32, 32, 32), ForeColor = Color.White, Font = new Font("Segoe UI", 10f), Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) };
    f.Controls.Add(new Label { Text = "Setting up for first use…", AutoSize = true, Location = new Point(20, 18) });
    f.Controls.Add(new ProgressBar { Style = ProgressBarStyle.Marquee, Location = new Point(20, 50), Size = new Size(320, 14) });
    Exception err = null;
    f.Shown += (s, e) => new Thread(() => { try { Unpack(dir); } catch (Exception x) { err = x; } f.BeginInvoke((Action)f.Close); }) { IsBackground = true }.Start();
    Application.Run(f);
    if (err != null) throw err;
  }

  [STAThread] static void Main(string[] args) {
    Application.EnableVisualStyles();
    try {
      string id; using (var r = new StreamReader(Res("id.txt"))) id = r.ReadToEnd().Trim();
      var home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
      var dir = Path.Combine(home, "app-" + id); var exe = Path.Combine(dir, Name + ".exe");
      using (var m = new Mutex(false, "BlockoutStudioSetup")) {
        try { m.WaitOne(); } catch (AbandonedMutexException) { }
        try {
          if (!File.Exists(exe)) {
            Directory.CreateDirectory(home); UnpackWithSplash(dir);
            foreach (var old in Directory.GetDirectories(home, "app-*").Where(d => d != dir)) try { var gone = old.EndsWith(".old") ? old : old + ".old"; if (gone != old) Directory.Move(old, gone); Directory.Delete(gone, true); } catch { } // earlier versions; the move fails, and nothing is deleted, if one is still open
          }
        } finally { m.ReleaseMutex(); }
      }
      Environment.SetEnvironmentVariable("BLOCKOUT_EXE", Application.ExecutablePath);
      Process.Start(new ProcessStartInfo(exe, string.Join(" ", args.Select(x => "\"" + x + "\""))) { UseShellExecute = true, WorkingDirectory = dir });
    } catch (Exception e) { MessageBox.Show("Blockout Studio could not start.\n\n" + e.Message, Name, MessageBoxButtons.OK, MessageBoxIcon.Error); }
  }
}
