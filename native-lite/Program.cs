using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace KhpReportNative
{
    static class Program
    {
        [STAThread]
        static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainForm());
        }
    }

    public class RainbowTitleLabel : Control
    {
        private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        private int phase;

        public string TitleText { get; set; }
        public string SubtitleText { get; set; }

        public RainbowTitleLabel()
        {
            DoubleBuffered = true;
            TitleText = "";
            SubtitleText = "";
            timer.Interval = 90;
            timer.Tick += delegate
            {
                phase = (phase + 1) % 360;
                Invalidate();
            };
            timer.Start();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) timer.Dispose();
            base.Dispose(disposing);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.Clear(BackColor);
            e.Graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;

            var x = 0f;
            var y = 8f;
            DrawTitlePart(e.Graphics, "BÁO CÁO", ForeColor, ref x, y);
            x += 14f;
            DrawRainbowWord(e.Graphics, "GẤU", ref x, y);
            x += 14f;
            DrawTitlePart(e.Graphics, "KHP", ForeColor, ref x, y);

            using (var subtitleFont = new Font(Font.FontFamily, 9F, FontStyle.Regular))
            using (var subtitleBrush = new SolidBrush(Color.FromArgb(95, 95, 95)))
            {
                e.Graphics.DrawString(SubtitleText, subtitleFont, subtitleBrush, 2f, 43f);
            }
        }

        private void DrawTitlePart(Graphics g, string text, Color color, ref float x, float y)
        {
            using (var brush = new SolidBrush(color))
            {
                g.DrawString(text, Font, brush, x, y);
            }
            x += g.MeasureString(text, Font, Int32.MaxValue, StringFormat.GenericTypographic).Width;
        }

        private void DrawRainbowWord(Graphics g, string text, ref float x, float y)
        {
            for (int i = 0; i < text.Length; i++)
            {
                var ch = text[i].ToString();
                using (var brush = new SolidBrush(ColorFromHue((phase + i * 120) % 360)))
                {
                    g.DrawString(ch, Font, brush, x, y);
                }
                x += g.MeasureString(ch, Font, Int32.MaxValue, StringFormat.GenericTypographic).Width;
            }
        }

        private Color ColorFromHue(int hue)
        {
            var h = hue / 60.0;
            var c = 1.0;
            var x = c * (1 - Math.Abs(h % 2 - 1));
            double r = 0, g = 0, b = 0;
            if (h < 1) { r = c; g = x; }
            else if (h < 2) { r = x; g = c; }
            else if (h < 3) { g = c; b = x; }
            else if (h < 4) { g = x; b = c; }
            else if (h < 5) { r = x; b = c; }
            else { r = c; b = x; }
            return Color.FromArgb((int)(r * 255), (int)(g * 255), (int)(b * 255));
        }
    }

    public class GlowProgressBar : Control
    {
        private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
        private int phase;
        private int value;

        public int Minimum { get; set; }
        public int Maximum { get; set; }
        public int Value
        {
            get { return value; }
            set
            {
                this.value = Math.Max(Minimum, Math.Min(Maximum, value));
                Invalidate();
            }
        }
        public bool Running { get; set; }

        public GlowProgressBar()
        {
            DoubleBuffered = true;
            Minimum = 0;
            Maximum = 100;
            Height = 34;
            timer.Interval = 45;
            timer.Tick += delegate { phase = (phase + 8) % 240; if (Running) Invalidate(); };
            timer.Start();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing) timer.Dispose();
            base.Dispose(disposing);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias;
            var rect = new Rectangle(1, 5, Width - 3, Height - 11);
            using (var back = new SolidBrush(Color.FromArgb(225, 229, 235))) e.Graphics.FillRectangle(back, rect);
            using (var border = new Pen(Color.FromArgb(Running ? 80 : 170, Running ? 120 : 170, Running ? 255 : 170))) e.Graphics.DrawRectangle(border, rect);

            var span = Math.Max(1, Maximum - Minimum);
            var ratio = (Value - Minimum) / (float)span;
            var fillWidth = Math.Max(0, (int)((rect.Width - 2) * ratio));
            if (fillWidth <= 0) return;

            var fill = new Rectangle(rect.X + 1, rect.Y + 1, fillWidth, rect.Height - 1);
            using (var brush = new System.Drawing.Drawing2D.LinearGradientBrush(fill, Color.FromArgb(34, 197, 94), Color.FromArgb(56, 189, 248), 0f))
            {
                e.Graphics.FillRectangle(brush, fill);
            }
            if (Running)
            {
                using (var shine = new SolidBrush(Color.FromArgb(90, Color.White)))
                {
                    var x = fill.X + ((phase * 3) % Math.Max(1, fill.Width + 80)) - 80;
                    e.Graphics.FillRectangle(shine, new Rectangle(x, fill.Y, 42, fill.Height));
                }
            }
            using (var textBrush = new SolidBrush(Color.FromArgb(35, 35, 35)))
            using (var sf = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center })
            {
                e.Graphics.DrawString(Value + "%", new Font("Segoe UI", 8F, FontStyle.Bold), textBrush, rect, sf);
            }
        }
    }

    public class MainForm : Form
    {
        private readonly List<InputSlot> slots = new List<InputSlot>
        {
            new InputSlot("smp", "Dữ liệu SMP", "SMP"),
            new InputSlot("vtos_service_gal", "VTOS dịch vụ GAL", "VTOS"),
            new InputSlot("vtos_service_nhi", "VTOS dịch vụ NHI", "VTOS"),
            new InputSlot("vtos_dong_rut_gal", "VTOS đóng/rút GAL", "VTOS"),
            new InputSlot("vtos_dong_rut_nhi", "VTOS đóng/rút NHI", "VTOS"),
            new InputSlot("vtos_nang_ha_gal", "VTOS nâng/hạ GAL", "VTOS"),
            new InputSlot("vtos_nang_ha_nhi", "VTOS nâng/hạ NHI", "VTOS"),
            new InputSlot("catos_nang_hang", "CATOS nâng hàng", "CATOS"),
            new InputSlot("catos_dich_vu", "CATOS dịch vụ", "CATOS"),
            new InputSlot("catos_ha_hang", "CATOS hạ hàng", "CATOS"),
        };

        private readonly Dictionary<string, string> selectedFiles = new Dictionary<string, string>();
        private readonly Dictionary<string, Label> fileLabels = new Dictionary<string, Label>();
        private readonly Dictionary<string, Label> statusMarks = new Dictionary<string, Label>();
        private readonly Label statusLabel = new Label();
        private readonly GlowProgressBar progressBar = new GlowProgressBar();
        private readonly TextBox logBox = new TextBox();
        private readonly Button runButton = new Button();
        private readonly Button totalButton = new Button();
        private readonly List<Control> dimDuringRun = new List<Control>();
        private readonly string appDir;
        private readonly string dataDir;

        public MainForm()
        {
            appDir = AppDomain.CurrentDomain.BaseDirectory;
            dataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Bao Cao Gau KHP Native");

            Text = "Báo Cáo Gấu KHP - Native Lite";
            StartPosition = FormStartPosition.CenterScreen;
            Width = 980;
            Height = 720;
            MinimumSize = new Size(900, 620);
            Font = new Font("Segoe UI", 9F);
            BackColor = Color.FromArgb(248, 248, 248);

            BuildUi();
            Shown += delegate { StartupCheck(); };
        }

        private void BuildUi()
        {
            var root = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 1,
                RowCount = 4,
                Padding = new Padding(16),
            };
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 72));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 86));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 130));
            Controls.Add(root);

            var title = new RainbowTitleLabel
            {
                Dock = DockStyle.Fill,
                TitleText = "BÁO CÁO GẤU KHP",
                SubtitleText = "Tự động hoá báo cáo Excel — nhanh gọn, chuẩn số, đỡ cực mỗi ngày",
                Font = new Font("Segoe UI", 18F, FontStyle.Bold),
                ForeColor = Color.FromArgb(20, 20, 20),
            };
            root.Controls.Add(title, 0, 0);
            dimDuringRun.Add(title);

            var list = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 4,
                RowCount = 8,
                AutoScroll = true,
                CellBorderStyle = TableLayoutPanelCellBorderStyle.Single,
            };
            list.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 44));
            list.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 230));
            list.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            list.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 170));
            root.Controls.Add(list, 0, 1);
            dimDuringRun.Add(list);

            AddHeader(list, "✓", 0);
            AddHeader(list, "Loại file", 1);
            AddHeader(list, "File đã chọn", 2);
            AddHeader(list, "Thao tác", 3);

            var autoPanel = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 2,
                RowCount = 4,
                Padding = new Padding(6),
            };
            autoPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 28));
            autoPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            var autoKeys = new[] { "smp", "catos_nang_hang", "catos_ha_hang", "catos_dich_vu" };
            for (int i = 0; i < autoKeys.Length; i++)
            {
                var key = autoKeys[i];
                var mark = new Label { Dock = DockStyle.Fill, Text = "☐", TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 10F, FontStyle.Bold), ForeColor = Color.FromArgb(120, 120, 120) };
                statusMarks[key] = mark;
                autoPanel.Controls.Add(mark, 0, i);
                var info = new Label { Dock = DockStyle.Fill, Text = SlotLabel(key) + ": chưa có file", TextAlign = ContentAlignment.MiddleLeft, AutoEllipsis = true, ForeColor = Color.FromArgb(95, 95, 95) };
                fileLabels[key] = info;
                autoPanel.Controls.Add(info, 1, i);
            }
            list.Controls.Add(new Label { Dock = DockStyle.Fill, Text = "01", TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Segoe UI", 9F, FontStyle.Bold), Padding = new Padding(8, 0, 8, 0) }, 0, 1);
            list.Controls.Add(new Label { Dock = DockStyle.Fill, Text = "Dữ liệu SMP / CATOS", TextAlign = ContentAlignment.MiddleLeft, Font = new Font("Segoe UI", 9F, FontStyle.Bold), Padding = new Padding(8, 0, 8, 0) }, 1, 1);
            list.Controls.Add(autoPanel, 2, 1);
            var autoDetectButton = new Button
            {
                Text = "Tải file",
                Width = 92,
                Height = 30,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
            };
            autoDetectButton.Click += AutoDetectSmpCatosFiles;
            var autoButtonPanel = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.LeftToRight, WrapContents = false };
            var clearAutoButton = new Button { Text = "Xóa", Width = 58, Height = 30 };
            clearAutoButton.Click += ClearAutoSmpCatosFiles;
            autoButtonPanel.Controls.Add(autoDetectButton);
            autoButtonPanel.Controls.Add(clearAutoButton);
            list.Controls.Add(autoButtonPanel, 3, 1);

            var manualSlots = new List<InputSlot>();
            foreach (var slot in slots)
            {
                if (slot.Group == "VTOS") manualSlots.Add(slot);
            }
            for (int i = 0; i < manualSlots.Count; i++)
            {
                var slot = manualSlots[i];
                var row = i + 2;
                var markLabel = AddCell(list, String.Format("{0:00}", i + 2), row, 0, ContentAlignment.MiddleCenter, FontStyle.Bold);
                markLabel.Font = new Font("Segoe UI", 12F, FontStyle.Bold);
                statusMarks[slot.Key] = markLabel;
                AddCell(list, String.Format("{0}  [{1}]", slot.Label, slot.Group), row, 1, ContentAlignment.MiddleLeft, FontStyle.Bold);

                var fileLabel = new Label
                {
                    Dock = DockStyle.Fill,
                    Text = "Chưa chọn — sẽ tính 0",
                    TextAlign = ContentAlignment.MiddleLeft,
                    AutoEllipsis = true,
                    Padding = new Padding(8, 0, 8, 0),
                    ForeColor = Color.FromArgb(95, 95, 95),
                };
                fileLabels[slot.Key] = fileLabel;
                list.Controls.Add(fileLabel, 2, row);

                var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.LeftToRight, WrapContents = false };
                var choose = new Button { Text = "Chọn", Width = 66, Height = 28, Tag = slot.Key };
                choose.Click += ChooseFile;
                var clear = new Button { Text = "Xóa", Width = 58, Height = 28, Tag = slot.Key };
                clear.Click += ClearFile;
                buttons.Controls.Add(choose);
                buttons.Controls.Add(clear);
                list.Controls.Add(buttons, 3, row);
            }

            var actionPanel = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 2, RowCount = 2, Padding = new Padding(10, 10, 10, 8), BackColor = Color.FromArgb(248, 248, 248) };
            actionPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            actionPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 210));
            actionPanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 32));
            actionPanel.RowStyles.Add(new RowStyle(SizeType.Absolute, 34));
            root.Controls.Add(actionPanel, 0, 2);

            statusLabel.Dock = DockStyle.Fill;
            statusLabel.Text = "Sẵn sàng";
            statusLabel.TextAlign = ContentAlignment.MiddleLeft;
            statusLabel.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            actionPanel.Controls.Add(statusLabel, 0, 0);

            progressBar.Dock = DockStyle.Fill;
            progressBar.Minimum = 0;
            progressBar.Maximum = 100;
            actionPanel.Controls.Add(progressBar, 0, 1);

            runButton.Text = "BÁO CÁO KHP";
            runButton.Width = 190;
            runButton.Height = 31;
            runButton.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            runButton.Click += RunReport;

            totalButton.Text = "BÁO CÁO TỔNG";
            totalButton.Width = 190;
            totalButton.Height = 31;
            totalButton.Font = new Font("Segoe UI", 10F, FontStyle.Bold);
            totalButton.Click += RunTotalReport;

            var rightButtons = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false };
            rightButtons.Controls.Add(runButton);
            rightButtons.Controls.Add(totalButton);
            actionPanel.SetRowSpan(rightButtons, 2);
            actionPanel.Controls.Add(rightButtons, 1, 0);

            logBox.Dock = DockStyle.Fill;
            logBox.Multiline = true;
            logBox.ScrollBars = ScrollBars.Vertical;
            logBox.ReadOnly = true;
            logBox.BackColor = Color.White;
            logBox.Text = "Lỗi / cảnh báo / lịch sử chạy sẽ hiện ở đây.";
            root.Controls.Add(logBox, 0, 3);
            dimDuringRun.Add(logBox);
        }

        private void AddHeader(TableLayoutPanel panel, string text, int col)
        {
            var label = new Label
            {
                Dock = DockStyle.Fill,
                Text = text,
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                BackColor = Color.FromArgb(230, 230, 230),
            };
            panel.Controls.Add(label, col, 0);
        }

        private Label AddCell(TableLayoutPanel panel, string text, int row, int col, ContentAlignment align, FontStyle style)
        {
            var label = new Label
            {
                Dock = DockStyle.Fill,
                Text = text,
                TextAlign = align,
                Font = new Font("Segoe UI", 9F, style),
                Padding = new Padding(8, 0, 8, 0),
            };
            panel.Controls.Add(label, col, row);
            return label;
        }

        private void ChooseFile(object sender, EventArgs e)
        {
            var key = (string)((Control)sender).Tag;
            using (var dialog = new OpenFileDialog())
            {
                dialog.Title = "Chọn file XLSX";
                dialog.Filter = "Excel Workbook (*.xlsx)|*.xlsx";
                dialog.Multiselect = false;
                if (dialog.ShowDialog(this) != DialogResult.OK) return;
                SetSelectedFile(key, dialog.FileName);
            }
        }

        private void ClearFile(object sender, EventArgs e)
        {
            var key = (string)((Control)sender).Tag;
            selectedFiles.Remove(key);
            fileLabels[key].Text = IsAutoSlot(key) ? SlotLabel(key) + ": chưa có file" : "Chưa chọn — sẽ tính 0";
            fileLabels[key].ForeColor = Color.FromArgb(95, 95, 95);
            statusMarks[key].Text = IsAutoSlot(key) ? "☐" : SlotNumber(key);
            statusMarks[key].ForeColor = Color.FromArgb(95, 95, 95);
        }

        private void SetSelectedFile(string key, string filePath)
        {
            selectedFiles[key] = filePath;
            fileLabels[key].Text = (IsAutoSlot(key) ? SlotLabel(key) + ": " : "") + Path.GetFileName(filePath);
            fileLabels[key].ForeColor = Color.FromArgb(0, 90, 40);
            statusMarks[key].Text = IsAutoSlot(key) ? "✓" : SlotNumber(key);
            statusMarks[key].ForeColor = Color.FromArgb(0, 140, 60);
        }

        private void ClearAutoSmpCatosFiles(object sender, EventArgs e)
        {
            foreach (var key in new[] { "smp", "catos_nang_hang", "catos_ha_hang", "catos_dich_vu" })
            {
                selectedFiles.Remove(key);
                fileLabels[key].Text = SlotLabel(key) + ": chưa có file";
                fileLabels[key].ForeColor = Color.FromArgb(95, 95, 95);
                statusMarks[key].Text = "☐";
                statusMarks[key].ForeColor = Color.FromArgb(120, 120, 120);
            }
            WriteLog("Đã xóa các file SMP/CATOS đã tự nhận diện.");
        }

        private void AutoDetectSmpCatosFiles(object sender, EventArgs e)
        {
            using (var dialog = new OpenFileDialog())
            {
                dialog.Title = "Chọn file SMP/CATOS để tự nhận diện";
                dialog.Filter = "Excel Workbook (*.xlsx)|*.xlsx";
                dialog.Multiselect = true;
                if (dialog.ShowDialog(this) != DialogResult.OK) return;

                var assigned = 0;
                var unknown = new List<string>();
                var duplicates = new List<string>();
                foreach (var file in dialog.FileNames)
                {
                    var key = DetectSmpCatosSlot(file);
                    if (key == null)
                    {
                        unknown.Add(Path.GetFileName(file));
                        continue;
                    }
                    if (selectedFiles.ContainsKey(key))
                    {
                        duplicates.Add(Path.GetFileName(file) + " → " + SlotLabel(key));
                        continue;
                    }
                    SetSelectedFile(key, file);
                    assigned += 1;
                }

                var msg = "Đã tự nhận diện và gán " + assigned + " file SMP/CATOS.";
                if (unknown.Count > 0) msg += "\r\n\r\nKhông nhận diện được:\r\n- " + string.Join("\r\n- ", unknown.ToArray());
                if (duplicates.Count > 0) msg += "\r\n\r\nBỏ qua vì ô đã có file:\r\n- " + string.Join("\r\n- ", duplicates.ToArray());
                WriteLog(msg);
                MessageBox.Show(this, msg, "Tự nhận diện SMP/CATOS", MessageBoxButtons.OK, unknown.Count > 0 ? MessageBoxIcon.Warning : MessageBoxIcon.Information);
            }
        }

        private bool IsAutoSlot(string key)
        {
            return key == "smp" || key == "catos_nang_hang" || key == "catos_ha_hang" || key == "catos_dich_vu";
        }

        private string SlotLabel(string key)
        {
            foreach (var slot in slots) if (slot.Key == key) return slot.Label;
            return key;
        }

        private string SlotNumber(string key)
        {
            var number = 2;
            foreach (var slot in slots)
            {
                if (slot.Group != "VTOS") continue;
                if (slot.Key == key) return String.Format("{0:00}", number);
                number += 1;
            }
            return "";
        }

        private string DetectSmpCatosSlot(string filePath)
        {
            var headers = ReadXlsxHeaders(filePath, 20);
            if (HasHeaders(headers, "Số Pin", "Số container", "Phương án", "Người duyệt lệnh")) return "smp";
            if (HasHeaders(headers, "StaffCd", "FE", "Pickup Order No.", "Container No.")) return "catos_nang_hang";
            if (HasHeaders(headers, "Assigned User", "FE", "Job Order No (In)", "Container No.", "Delivery")) return "catos_ha_hang";
            if (HasHeaders(headers, "Create User", "SSR No.", "Container No.")) return "catos_dich_vu";
            return null;
        }

        private bool HasHeaders(HashSet<string> headers, params string[] required)
        {
            foreach (var name in required)
            {
                if (!headers.Contains(NormHeader(name))) return false;
            }
            return true;
        }

        private HashSet<string> ReadXlsxHeaders(string filePath, int maxRows)
        {
            var headers = new HashSet<string>();
            try
            {
                using (var archive = ZipFile.OpenRead(filePath))
                {
                    var sharedStrings = ReadSharedStrings(archive);
                    foreach (var sheet in FindWorksheetEntries(archive))
                    {
                        using (var reader = new StreamReader(sheet.Open(), Encoding.UTF8))
                        {
                            var xml = reader.ReadToEnd();
                            var rowCount = 0;
                            var pos = 0;
                            while (rowCount < maxRows)
                            {
                                var rowStart = xml.IndexOf("<row", pos, StringComparison.OrdinalIgnoreCase);
                                if (rowStart < 0) break;
                                var rowEnd = xml.IndexOf("</row>", rowStart, StringComparison.OrdinalIgnoreCase);
                                if (rowEnd < 0) break;
                                var rowXml = xml.Substring(rowStart, rowEnd - rowStart + 6);
                                ExtractCellValues(rowXml, sharedStrings, headers);
                                rowCount += 1;
                                pos = rowEnd + 6;
                            }
                        }
                        if (headers.Count > 0) break;
                    }
                }
            }
            catch { }
            return headers;
        }

        private List<ZipArchiveEntry> FindWorksheetEntries(ZipArchive archive)
        {
            var sheets = new List<ZipArchiveEntry>();
            foreach (var entry in archive.Entries)
            {
                var name = entry.FullName.Replace('\\', '/');
                if (name.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase) &&
                    name.EndsWith(".xml", StringComparison.OrdinalIgnoreCase)) sheets.Add(entry);
            }
            sheets.Sort((a, b) => StringComparer.OrdinalIgnoreCase.Compare(a.FullName, b.FullName));
            return sheets;
        }

        private List<string> ReadSharedStrings(ZipArchive archive)
        {
            var values = new List<string>();
            ZipArchiveEntry entry = null;
            foreach (var e in archive.Entries)
            {
                if (String.Equals(e.FullName.Replace('\\', '/'), "xl/sharedStrings.xml", StringComparison.OrdinalIgnoreCase))
                {
                    entry = e;
                    break;
                }
            }
            if (entry == null) return values;
            using (var reader = new StreamReader(entry.Open(), Encoding.UTF8))
            {
                var xml = reader.ReadToEnd();
                var pos = 0;
                while (true)
                {
                    var si1 = xml.IndexOf("<si", pos, StringComparison.OrdinalIgnoreCase);
                    if (si1 < 0) break;
                    var si2 = xml.IndexOf("</si>", si1, StringComparison.OrdinalIgnoreCase);
                    if (si2 < 0) break;
                    values.Add(ExtractTextRuns(xml.Substring(si1, si2 - si1 + 5)));
                    pos = si2 + 5;
                }
            }
            return values;
        }

        private void ExtractCellValues(string rowXml, List<string> sharedStrings, HashSet<string> headers)
        {
            var pos = 0;
            while (true)
            {
                var c1 = rowXml.IndexOf("<c", pos, StringComparison.OrdinalIgnoreCase);
                if (c1 < 0) break;
                var c2 = rowXml.IndexOf("</c>", c1, StringComparison.OrdinalIgnoreCase);
                if (c2 < 0) break;
                var cellXml = rowXml.Substring(c1, c2 - c1 + 4);
                var value = ExtractCellText(cellXml, sharedStrings);
                if (!string.IsNullOrWhiteSpace(value)) headers.Add(NormHeader(value));
                pos = c2 + 4;
            }
        }

        private string ExtractCellText(string cellXml, List<string> sharedStrings)
        {
            if (cellXml.IndexOf("t=\"inlineStr\"", StringComparison.OrdinalIgnoreCase) >= 0 ||
                cellXml.IndexOf("t='inlineStr'", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                return ExtractTextRuns(cellXml);
            }
            var v1 = cellXml.IndexOf("<v", StringComparison.OrdinalIgnoreCase);
            if (v1 < 0) return ExtractTextRuns(cellXml);
            var gt = cellXml.IndexOf('>', v1);
            var v2 = cellXml.IndexOf("</v>", gt + 1, StringComparison.OrdinalIgnoreCase);
            if (gt < 0 || v2 < 0) return "";
            var raw = cellXml.Substring(gt + 1, v2 - gt - 1);
            if (cellXml.IndexOf("t=\"s\"", StringComparison.OrdinalIgnoreCase) >= 0 ||
                cellXml.IndexOf("t='s'", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                int idx;
                if (int.TryParse(raw, out idx) && idx >= 0 && idx < sharedStrings.Count) return sharedStrings[idx];
                return "";
            }
            return System.Net.WebUtility.HtmlDecode(raw);
        }

        private string ExtractTextRuns(string xml)
        {
            var sb = new StringBuilder();
            var pos = 0;
            while (true)
            {
                var t1 = xml.IndexOf("<t", pos, StringComparison.OrdinalIgnoreCase);
                if (t1 < 0) break;
                var gt = xml.IndexOf('>', t1);
                var t2 = xml.IndexOf("</t>", gt + 1, StringComparison.OrdinalIgnoreCase);
                if (gt < 0 || t2 < 0) break;
                sb.Append(System.Net.WebUtility.HtmlDecode(xml.Substring(gt + 1, t2 - gt - 1)));
                pos = t2 + 4;
            }
            return sb.ToString();
        }

        private string NormHeader(string value)
        {
            if (value == null) return "";
            var s = value.Trim().ToLowerInvariant();
            s = s.Replace("đ", "d");
            var normalized = s.Normalize(NormalizationForm.FormD);
            var sb = new StringBuilder();
            foreach (var ch in normalized)
            {
                var cat = System.Globalization.CharUnicodeInfo.GetUnicodeCategory(ch);
                if (cat != System.Globalization.UnicodeCategory.NonSpacingMark && char.IsLetterOrDigit(ch)) sb.Append(ch);
            }
            return sb.ToString();
        }

        private void StartupCheck()
        {
            Directory.CreateDirectory(dataDir);
            Directory.CreateDirectory(Path.Combine(dataDir, "history"));
            Directory.CreateDirectory(Path.Combine(dataDir, "temp"));

            CleanupTemp();
            var missing = new List<string>();
            if (!File.Exists(WorkerPath())) missing.Add("worker\\khp-worker.exe");
            if (!File.Exists(TemplatePath("khp"))) missing.Add("templates\\Tổng sản lượng KHP.xlsx");
            if (!File.Exists(TemplatePath("total"))) missing.Add("templates\\BAO CAO TONG.xlsx");
            if (!File.Exists(EmployeeTemplatePath())) missing.Add("templates\\nhanvien.xlsx");

            if (missing.Count > 0)
            {
                MessageBox.Show(this,
                    "Bộ file chương trình không đầy đủ. Có thể antivirus đã xoá file hoặc người dùng xoá nhầm.\r\n\r\nThiếu:\r\n- " + string.Join("\r\n- ", missing.ToArray()),
                    "Thiếu file nguồn", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }

            WriteLog("Startup OK. Đã kiểm tra worker/template và dọn file tạm.");
        }

        private void CleanupTemp()
        {
            var temp = Path.Combine(dataDir, "temp");
            if (!Directory.Exists(temp)) return;
            foreach (var entry in Directory.GetFileSystemEntries(temp))
            {
                try
                {
                    var age = DateTime.Now - File.GetLastWriteTime(entry);
                    if (age.TotalHours < 6) continue;
                    if (Directory.Exists(entry)) Directory.Delete(entry, true);
                    else File.Delete(entry);
                }
                catch { }
            }
        }

        private void RunReport(object sender, EventArgs e)
        {
            RunReportWithType("khp");
        }

        private void RunTotalReport(object sender, EventArgs e)
        {
            RunReportWithType("total");
        }

        private void RunReportWithType(string reportType)
        {
            using (var dialog = new SaveFileDialog())
            {
                dialog.Title = "Chọn nơi lưu báo cáo";
                dialog.Filter = "Excel Workbook (*.xlsx)|*.xlsx";
                dialog.FileName = DefaultOutputName(reportType);
                if (dialog.ShowDialog(this) != DialogResult.OK) return;

                SetRunningFocus(true);
                runButton.Enabled = false;
                totalButton.Enabled = false;
                progressBar.Running = true;
                progressBar.Value = 3;
                statusLabel.Text = "Bắt đầu xử lý...";
                WriteLog("Bắt đầu xử lý...");

                ThreadPool.QueueUserWorkItem(delegate
                {
                    try
                    {
                        var result = ExecuteWorker(dialog.FileName, reportType);
                        BeginInvoke(new Action(delegate
                        {
                            progressBar.Value = 100;
                            if (result.ExitCode == 0)
                            {
                                statusLabel.Text = "Hoàn thành";
                                WriteLog("Hoàn thành: " + dialog.FileName);
                                if (MessageBox.Show(this, "Đã tạo báo cáo xong. Mở file kết quả không?", "Hoàn thành", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                                {
                                    Process.Start(dialog.FileName);
                                }
                            }
                            else
                            {
                                statusLabel.Text = "Có lỗi cần xử lý";
                                WriteLog("Lỗi worker, mã: " + result.ExitCode + "\r\n" + result.Output + "\r\n" + result.Error);
                                MessageBox.Show(this, "Có lỗi khi tạo báo cáo. Xem khung log phía dưới để biết chi tiết.", "Lỗi", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            }
                            progressBar.Running = false;
                            SetRunningFocus(false);
                            runButton.Enabled = true;
                            totalButton.Enabled = true;
                        }));
                    }
                    catch (Exception ex)
                    {
                        BeginInvoke(new Action(delegate
                        {
                            statusLabel.Text = "Có lỗi cần xử lý";
                            WriteLog(ex.ToString());
                            MessageBox.Show(this, ex.Message, "Lỗi", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            progressBar.Running = false;
                            SetRunningFocus(false);
                            runButton.Enabled = true;
                            totalButton.Enabled = true;
                        }));
                    }
                });
            }
        }

        private void SetRunningFocus(bool running)
        {
            foreach (var control in dimDuringRun)
            {
                control.Enabled = !running;
                control.BackColor = running ? Color.FromArgb(222, 222, 222) : Color.FromArgb(248, 248, 248);
                control.ForeColor = running ? Color.FromArgb(125, 125, 125) : Color.FromArgb(20, 20, 20);
            }
            logBox.BackColor = running ? Color.FromArgb(235, 235, 235) : Color.White;
            statusLabel.ForeColor = running ? Color.FromArgb(0, 86, 190) : Color.FromArgb(20, 20, 20);
            statusLabel.Font = new Font("Segoe UI", running ? 11F : 10F, FontStyle.Bold);
        }

        private WorkerResult ExecuteWorker(string outputPath, string reportType)
        {
            var jobId = DateTime.Now.ToString("yyyy-MM-ddTHH-mm-ss-fff");
            var jobTemp = Path.Combine(dataDir, "temp", "job-" + jobId);
            Directory.CreateDirectory(jobTemp);
            var logPath = Path.Combine(dataDir, "history", "khp-report-" + jobId + ".json");
            var inputsPath = Path.Combine(jobTemp, "inputs.json");
            File.WriteAllText(inputsPath, BuildInputsJson(), Encoding.UTF8);

            var args = "--template " + Quote(TemplatePath(reportType)) +
                       " --report-type " + reportType +
                       (reportType == "total" ? " --employee-template " + Quote(EmployeeTemplatePath()) : "") +
                       " --output " + Quote(outputPath) +
                       " --report-json " + Quote(logPath) +
                       " --job-temp " + Quote(jobTemp) +
                       " --inputs-file " + Quote(inputsPath);

            var psi = new ProcessStartInfo
            {
                FileName = WorkerPath(),
                Arguments = args,
                WorkingDirectory = jobTemp,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };

            using (var p = Process.Start(psi))
            {
                var outputBuilder = new StringBuilder();
                var errorBuilder = new StringBuilder();
                p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data != null) outputBuilder.AppendLine(e.Data);
                };
                p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    if (e.Data.StartsWith("__KHP_PROGRESS__"))
                    {
                        HandleProgressLine(e.Data);
                    }
                    else
                    {
                        errorBuilder.AppendLine(e.Data);
                    }
                };
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                try { Directory.Delete(jobTemp, true); } catch { }
                return new WorkerResult { ExitCode = p.ExitCode, Output = outputBuilder.ToString(), Error = errorBuilder.ToString() };
            }
        }

        private void HandleProgressLine(string line)
        {
            var payload = line.Substring("__KHP_PROGRESS__".Length);
            var sep = payload.IndexOf('|');
            if (sep <= 0) return;
            int percent;
            if (!int.TryParse(payload.Substring(0, sep), out percent)) return;
            var message = payload.Substring(sep + 1);
            percent = Math.Max(0, Math.Min(100, percent));
            BeginInvoke(new Action(delegate
            {
                progressBar.Value = percent;
                statusLabel.Text = message;
                WriteLog(percent + "% - " + message);
            }));
        }

        private string BuildInputsJson()
        {
            var sb = new StringBuilder();
            sb.Append("{");
            var first = true;
            foreach (var kv in selectedFiles)
            {
                if (!first) sb.Append(",");
                first = false;
                sb.Append("\n  \"").Append(JsonEscape(kv.Key)).Append("\": ");
                sb.Append("\"").Append(JsonEscape(kv.Value)).Append("\"");
            }
            if (!first) sb.Append("\n");
            sb.Append("}");
            return sb.ToString();
        }

        private static string JsonEscape(string value)
        {
            if (value == null) return "";
            return value.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n");
        }

        private string WorkerPath() { return Path.Combine(appDir, "worker", "khp-worker.exe"); }
        private string TemplatePath(string reportType) { return Path.Combine(appDir, "templates", reportType == "total" ? "BAO CAO TONG.xlsx" : "Tổng sản lượng KHP.xlsx"); }
        private string EmployeeTemplatePath() { return Path.Combine(appDir, "templates", "nhanvien.xlsx"); }
        private static string Quote(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }

        private static string DefaultOutputName(string reportType)
        {
            var prefix = reportType == "total" ? "BAO CAO TONG" : "Tổng sản lượng KHP";
            return prefix + " - " + DateTime.Now.ToString("yyyy-MM-dd HH-mm") + ".xlsx";
        }

        private void WriteLog(string text)
        {
            logBox.AppendText("\r\n\r\n[" + DateTime.Now.ToString("HH:mm:ss") + "] " + text);
        }

        private class InputSlot
        {
            public readonly string Key;
            public readonly string Label;
            public readonly string Group;
            public InputSlot(string key, string label, string group)
            {
                Key = key;
                Label = label;
                Group = group;
            }
        }

        private class WorkerResult
        {
            public int ExitCode;
            public string Output;
            public string Error;
        }
    }
}
