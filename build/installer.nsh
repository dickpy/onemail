; Custom NSIS hooks for reliable in-app silent updates.
; Included before allowOnlyOneInstallerInstance.nsh.

Var /GLOBAL onemailCloseAttempts
Var /GLOBAL omTaskXmlPath
Var /GLOBAL omXmlEscOut

!macro omXmlEscape srcVar outVar
  Push $0
  Push $1
  Push $2
  StrCpy ${outVar} ""
  StrCpy $0 0
  ${Do}
    StrCpy $1 ${srcVar} 1 $0
    ${If} $1 == ""
      ${Break}
    ${EndIf}
    ${If} $1 == "&"
      StrCpy $2 "&amp;"
    ${ElseIf} $1 == "<"
      StrCpy $2 "&lt;"
    ${ElseIf} $1 == ">"
      StrCpy $2 "&gt;"
    ${Else}
      StrCpy $2 $1
    ${EndIf}
    StrCpy ${outVar} "${outVar}$2"
    IntOp $0 $0 + 1
  ${Loop}
  Pop $2
  Pop $1
  Pop $0
!macroend

!macro preInit
  ${If} ${Silent}
  ${AndIf} ${isUpdated}
    ${GetParameters} $R0
    ${GetOptions} $R0 "--om-schtask" $R1
    ${If} ${Errors}
      ; Outer stub: an Electron updater (0.1.15/0.1.16 splash helper or the main process)
      ; can spawn NSIS inside a KILL_ON_JOB_CLOSE Job Object, where closing the parent
      ; kills the installer too. Re-launch the real installer through Task Scheduler
      ; (InteractiveToken, LeastPrivilege) so it runs under svchost Schedule service,
      ; outside any caller job. Exit 0 so legacy helpers exit cleanly on their own.
      StrCpy $omTaskXmlPath "$TEMP\onemail-silent-update-task.xml"
      StrCpy $R2 "$R0 --om-schtask"
      !insertmacro omXmlEscape $EXEPATH $omXmlEscOut
      StrCpy $R3 $omXmlEscOut
      !insertmacro omXmlEscape $R2 $omXmlEscOut
      StrCpy $R4 $omXmlEscOut
      ClearErrors
      FileOpen $R5 $omTaskXmlPath w
      ${IfNot} ${Errors}
        FileWriteByte $R5 0xFF
        FileWriteByte $R5 0xFE
        FileWriteUTF16LE $R5 '<?xml version="1.0" encoding="UTF-16"?>$\r$\n'
        FileWriteUTF16LE $R5 '<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">$\r$\n'
        FileWriteUTF16LE $R5 '<Principals><Principal id="Author"><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>$\r$\n'
        FileWriteUTF16LE $R5 '<Settings><MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><AllowStartOnDemand>true</AllowStartOnDemand><Enabled>true</Enabled><ExecutionTimeLimit>PT2H</ExecutionTimeLimit></Settings>$\r$\n'
        FileWriteUTF16LE $R5 '<Triggers /><Actions Context="Author"><Exec><Command>$R3</Command><Arguments>$R4</Arguments></Exec></Actions></Task>$\r$\n'
        FileClose $R5
        nsExec::Exec `"$SYSDIR\schtasks.exe" /Create /TN "onemail-silent-update" /XML "$omTaskXmlPath" /F`
        Pop $R6
        ${If} $R6 == 0
          nsExec::Exec `"$SYSDIR\schtasks.exe" /Run /TN "onemail-silent-update"`
          Pop $R6
          ${If} $R6 == 0
            SetErrorLevel 0
            Quit
          ${EndIf}
        ${EndIf}
        Delete $omTaskXmlPath
      ${EndIf}
    ${Else}
      ; Inner installer started by Task Scheduler: remove the one-shot task and XML.
      nsExec::Exec `"$SYSDIR\schtasks.exe" /Delete /TN "onemail-silent-update" /F`
      Pop $R6
      Delete "$TEMP\onemail-silent-update-task.xml"
    ${EndIf}
  ${EndIf}
!macroend

!macro customCheckAppRunning
  ; Runs in the job-independent installer. Close every onemail.exe (main app, renderers
  ; and legacy update helpers) before old-uninstaller and atomicRMDir touch $INSTDIR.
  ; Never pass /T to taskkill. Never Quit silently if a handle lingers.
  StrCpy $onemailCloseAttempts 0
  ${Do}
    nsExec::Exec `"$SYSDIR\taskkill.exe" /F /IM "${APP_EXECUTABLE_FILENAME}"`
    Pop $0
    Sleep 500
    IntOp $onemailCloseAttempts $onemailCloseAttempts + 1
    nsExec::Exec `"$SYSDIR\cmd.exe" /C tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /FO CSV /NH | "$SYSDIR\findstr.exe" /B /I /C:"\"${APP_EXECUTABLE_FILENAME}\""`
    Pop $0
    ${If} $0 != 0
      ${Break}
    ${EndIf}
  ${LoopUntil} $onemailCloseAttempts >= 20
!macroend

!macro customInstall
  ; Relaunch the executable directly in silent --force-run updates: NSIS's StartApp goes
  ; through a .lnk + StdUtils.ExecShellAsUser, which is unreliable from a task context.
  ${If} ${isForceRun}
  ${AndIf} ${Silent}
    Exec `"$INSTDIR\${APP_EXECUTABLE_FILENAME}"`
  ${EndIf}
!macroend
