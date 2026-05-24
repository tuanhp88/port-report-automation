from pathlib import Path
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

out = Path(r"C:\Users\tuan\.openclaw\workspace\state\cach-tinh-bao-cao-tong-khp.docx")
out.parent.mkdir(parents=True, exist_ok=True)

doc = Document()
styles = doc.styles
styles["Normal"].font.name = "Times New Roman"
styles["Normal"].font.size = Pt(12)

p = doc.add_paragraph()
p.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = p.add_run("CÁCH TÍNH BÁO CÁO TỔNG KHP")
run.bold = True
run.font.size = Pt(16)

p = doc.add_paragraph()
p.add_run("Phạm vi: ").bold = True
p.add_run("Tài liệu này mô tả cách phần mềm tính các chỉ tiêu trong Báo cáo tổng, đặc biệt là nhóm SMP tại cột Tổng toàn bộ và các cột đơn vị TTDVKH, NDV, NHI, GAL.")

p = doc.add_paragraph()
p.add_run("Nguồn dữ liệu chính: ").bold = True
p.add_run("File SMP. Cột dùng để phân loại nghiệp vụ là cột “Phương Án”. Cột dùng để xác định nhân viên/đơn vị là “Người duyệt lệnh”, đối chiếu với danh sách nhân viên trong file mẫu nhân sự.")

doc.add_heading("1. Cách tính cột Tổng toàn bộ", level=1)
items = [
    ("Nâng hàng", "Đếm số lượng dòng có giá trị tại cột Phương Án bằng “LẤY NGUYÊN”."),
    ("Hạ hàng", "Đếm số lượng dòng có giá trị tại cột Phương Án bằng “HẠ BÃI”."),
    ("Nâng rỗng", "Đếm số lượng dòng có giá trị tại cột Phương Án bằng “CẤP RỖNG”."),
    ("Hạ rỗng", "Đếm số lượng dòng có giá trị tại cột Phương Án bằng “TRẢ RỖNG”."),
    ("Dịch vụ", "Lấy tổng số dòng SMP trừ đi Nâng hàng, Hạ hàng, Nâng rỗng, Hạ rỗng, đồng thời trừ thêm các dòng có chứa chữ “PHỤ THU NÂNG HẠ” tại cột Phương Án."),
]
for name, desc in items:
    p = doc.add_paragraph(style=None)
    p.style = doc.styles["List Bullet"]
    p.add_run(f"{name}: ").bold = True
    p.add_run(desc)

doc.add_heading("2. Cách tính các cột TTDVKH, NDV, NHI, GAL", level=1)
p = doc.add_paragraph()
p.add_run("Nguyên tắc chung: ").bold = True
p.add_run("Mỗi cột đơn vị chỉ tính các dòng SMP có Người duyệt lệnh thuộc nhân viên của đơn vị tương ứng. Sau khi lọc theo đơn vị, cách phân loại chỉ tiêu giống cột Tổng toàn bộ.")

for unit in ["TTDVKH", "NDV", "NHI", "GAL"]:
    doc.add_heading(unit, level=2)
    bullets = [
        "Lọc các dòng SMP có Người duyệt lệnh thuộc đơn vị " + unit + ".",
        "Nâng hàng = số dòng có Phương Án bằng “LẤY NGUYÊN”.",
        "Hạ hàng = số dòng có Phương Án bằng “HẠ BÃI”.",
        "Nâng rỗng = số dòng có Phương Án bằng “CẤP RỖNG”.",
        "Hạ rỗng = số dòng có Phương Án bằng “TRẢ RỖNG”.",
        "Dịch vụ = số dòng còn lại sau khi trừ Nâng hàng, Hạ hàng, Nâng rỗng, Hạ rỗng và trừ các dòng có chứa “PHỤ THU NÂNG HẠ” tại cột Phương Án.",
    ]
    for text in bullets:
        doc.add_paragraph(text, style="List Bullet")

doc.add_heading("3. Ghi chú xử lý chữ", level=1)
notes = [
    "Phần mềm chuẩn hoá chữ khi so sánh: không phân biệt hoa/thường và bỏ dấu tiếng Việt để tránh lỗi do cách gõ khác nhau.",
    "Các dòng có Phương Án chứa “PHỤ THU NÂNG HẠ” không được tính vào Dịch vụ.",
    "Nếu Người duyệt lệnh không khớp với danh sách nhân viên/đơn vị thì dòng đó vẫn được tính vào Tổng toàn bộ, nhưng không được cộng vào TTDVKH, NDV, NHI hoặc GAL.",
]
for text in notes:
    doc.add_paragraph(text, style="List Bullet")

doc.save(out)
print(out)
