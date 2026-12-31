' Archie-Post daemon: jalan otomatis setiap login Windows.
' Jendela disembunyikan total (0). Semua output masuk ke logs\daemon.log
' supaya tidak ada jendela cmd hitam nganggur di taskbar.
' Matikan: ARCHIE-POST.bat -> menu [9] -> [2], atau hapus task ArchiePost-Daemon.
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = "C:\Archie-Bot\Archie-Post"
sh.Run "cmd /c chcp 65001 >nul & node daemon.js >> logs\daemon.log 2>&1", 0, False
