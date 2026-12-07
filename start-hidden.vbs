' Bridge launcher: start bridge without a visible console window.
' Usage: double-click this file, or: wscript start-hidden.vbs
Dim sh, fso, here
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
here = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = here
' 0 = hidden window, False = do not wait (guard loop keeps running)
sh.Run "cmd /c """ & here & "\start-with-dsh-port.bat"" >> """ & here & "\state\launcher.log"" 2>&1", 0, False
