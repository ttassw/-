Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
target = "powershell -ExecutionPolicy Bypass -File " & Chr(34) & fso.BuildPath(scriptDir, "serve-local.ps1") & Chr(34)

shell.Run target, 0, False
