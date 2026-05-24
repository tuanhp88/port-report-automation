using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace BaoCaoGauLauncher
{
    internal static class Program
    {
        [STAThread]
        private static int Main()
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string appExe = Path.Combine(root, "app", "Bao Cao Gau KHP.exe");
            if (!File.Exists(appExe))
            {
                MessageBox.Show("Khong tim thay app\\Bao Cao Gau KHP.exe", "Bao Cao Gau KHP", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            ProcessStartInfo info = new ProcessStartInfo
            {
                FileName = appExe,
                WorkingDirectory = Path.GetDirectoryName(appExe),
                UseShellExecute = true
            };
            Process.Start(info);
            return 0;
        }
    }
}
