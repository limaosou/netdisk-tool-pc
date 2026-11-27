; --- 狸猫工具箱自定义 NSIS 脚本 ---
; 目标：开始菜单「狸猫工具箱」文件夹下同时放两个快捷方式（启动 + 卸载）
; 卸载快捷方式调用 Uninstall-Helper.ps1，弹出三选一（含一键清空目录）

!macro customInstall
  ; menuCategory = 狸猫工具箱 → MENU_FILENAME 已由 electron-builder 定义
  ; 启动快捷方式由 electron-builder 自动创建于 $SMPROGRAMS\${MENU_FILENAME}\
  ; 这里补一个卸载快捷方式到同一文件夹
  !ifdef MENU_FILENAME
    CreateShortcut "$SMPROGRAMS\${MENU_FILENAME}\卸载${SHORTCUT_NAME}.lnk" \
      "$WINDIR\System32\WindowsPowerShell\v1.0\powershell.exe" \
      '-NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\Uninstall-Helper.ps1"' \
      "$WINDIR\System32\shell32.dll" 21
  !endif
!macroend

!macro customUnInstall
  ; 卸载时移除我们自建的卸载快捷方式（electron-builder 默认只删启动项）
  !ifdef MENU_FILENAME
    Delete "$SMPROGRAMS\${MENU_FILENAME}\卸载${SHORTCUT_NAME}.lnk"
    RMDir "$SMPROGRAMS\${MENU_FILENAME}"
  !endif
!macroend
