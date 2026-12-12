; electron-builder removes the ProgId but leaves the extension's default value
; and Explorer's OpenWith entries. Remove them only when they still point at
; this app, so another handler is never deleted.
!include "LogicLib.nsh"

!macro customUnInstall
  ReadRegStr $0 SHELL_CONTEXT "Software\Classes\.asteron" ""
  ${If} $0 == "Asteron Analysis"
    DeleteRegKey SHELL_CONTEXT "Software\Classes\.asteron"
    DeleteRegKey SHELL_CONTEXT "Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.asteron"
  ${EndIf}
!macroend
