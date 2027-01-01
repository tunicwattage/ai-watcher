Target amd64-unicode
Unicode true
RequestExecutionLevel user
Name "AI Watcher"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\AI Watcher"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
Section
  IfFileExists "$INSTDIR\*.*" 0 clean
    MessageBox MB_OK "Installation folder already in use. Uninstall the previous version first." /SD IDOK
    Abort
  clean:
  SetOutPath "$INSTDIR"
  File /r "payload\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIWatcher" "DisplayName" "AI Watcher"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIWatcher" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIWatcher" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\AIWatcher"
SectionEnd
