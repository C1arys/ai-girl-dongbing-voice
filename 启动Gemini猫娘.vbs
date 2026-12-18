Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
electronExe = dir & "\node_modules\electron\dist\electron.exe"
If Not fso.FileExists(electronExe) Then
  electronExe = sh.ExpandEnvironmentStrings("%USERPROFILE%") & "\xiaoke-cc\node_modules\electron\dist\electron.exe"
End If
sh.Run """" & electronExe & """ """ & dir & """", 0, False
