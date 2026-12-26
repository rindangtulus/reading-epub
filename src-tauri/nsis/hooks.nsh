; Changes to Tauri's installer template, through its hooks (tauri.conf.json, installerHooks).
;
; 1. Installing over an older version never offers to delete the user's data. The template's
;    installer can run the old uninstaller, which would show its "delete data" checkbox. An
;    uninstaller started that way runs from the install folder itself (a user's own start runs from
;    a copy in the temp folder): it then skips its page with the checkbox and never deletes data.
;    The installer also suggests installing over the old version instead of removing it first.
; 2. Deleting the data asks once more, with "No" as the default.
; 3. The desktop shortcut is offered, not preselected.

!define MUI_CUSTOMFUNCTION_GUIINIT AppGuiInit
!define MUI_CUSTOMFUNCTION_UNGUIINIT un.AppGuiInit

Var StartedByInstaller

; The template inserts this where functions may be defined and its variables are known.
!macro NSIS_HOOK_PREFINISHPAGE
  !define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED

  Function AppGuiInit
    ReadRegStr $0 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $0 != ""
    ${AndIf} $0 != "${VERSION}"
      StrCpy $ReinstallPageCheck 2 ; "don't uninstall"
    ${EndIf}
  FunctionEnd

  Function un.AppGuiInit
    ${If} $EXEDIR == $INSTDIR
    ${AndIf} $PassiveMode <> 1
      StrCpy $StartedByInstaller 1
      StrCpy $PassiveMode 1 ; skips the page with the checkbox
    ${EndIf}
  FunctionEnd
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ${If} $EXEDIR == $INSTDIR
    StrCpy $DeleteAppDataCheckboxState 0
    ${If} $StartedByInstaller = 1
      StrCpy $PassiveMode 0 ; still ask before closing a running app
    ${EndIf}
  ${ElseIf} $DeleteAppDataCheckboxState = 1
  ${AndIf} $PassiveMode <> 1
    ; Silent: only with /DELETEAPPDATA, which says it all.
    MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(confirmDeleteData)" /SD IDYES IDYES +2
    StrCpy $DeleteAppDataCheckboxState 0
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $StartedByInstaller = 1
    SetAutoClose true ; back to the installer
  ${EndIf}
!macroend
