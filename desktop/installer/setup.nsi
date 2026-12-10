; مثبّت NQ Phone — ملف واحد، تنصيب لليوزر الحالي (من غير صلاحيات أدمن)، ويدعم التنصيب الصامت: NQ-Phone-Setup.exe /S
Unicode true
!define APP "NQ Phone"
!define EXE "NQ Phone.exe"
!ifndef VER
  !define VER "2.3.0"
!endif
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\NQPhone"
!include "MUI2.nsh"
!include "FileFunc.nsh"
Name "${APP}"
OutFile "..\dist\NQ-Phone-Setup-${VER}.exe"
InstallDir "$LOCALAPPDATA\Programs\NQ Phone"
InstallDirRegKey HKCU "Software\NQPhone" "dir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "NQ Phone ${VER}"
Icon "..\assets\icon.ico"
UninstallIcon "..\assets\icon.ico"
VIProductVersion "${VER}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "NQ Phone — تليفون الشركة ولوحة التحكم"
VIAddVersionKey "FileVersion" "${VER}"
VIAddVersionKey "LegalCopyright" "NQ"
!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "شغّل NQ Phone دلوقتي"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Arabic"

Function .onInstSuccess
  IfSilent 0 done
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/R" $1
  IfErrors done
  Exec '"$INSTDIR\${EXE}"'
  done:
FunctionEnd

Section "Install"
  nsExec::Exec 'taskkill /F /IM "${EXE}"'
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  CreateDirectory "$SMPROGRAMS\${APP}"
  CreateShortCut "$SMPROGRAMS\${APP}\${APP}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\icon.ico"
  CreateShortCut "$SMPROGRAMS\${APP}\إلغاء التثبيت.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\NQPhone" "dir" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "NQ"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\icon.ico"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNKEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM "${EXE}"'
  Sleep 800
  Delete "$DESKTOP\${APP}.lnk"
  RMDir /r "$SMPROGRAMS\${APP}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "sa.nq.phone"
  DeleteRegKey HKCU "${UNKEY}"
  DeleteRegKey HKCU "Software\NQPhone"
  RMDir /r "$INSTDIR"
SectionEnd
