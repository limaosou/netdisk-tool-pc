# 狸猫工具箱 - 卸载助手
# 三选一：是 = 卸载后清空整个安装目录（含已下载文件）
#         否 = 仅卸载程序，保留目录
#         取消 = 不卸载
Add-Type -AssemblyName System.Windows.Forms

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$uninstaller = Join-Path $scriptDir "Uninstall LimaosouToolbox.exe"

$msg = "是否同时清空安装目录（含已下载文件）？`r`n`r`n`"是`"  = 卸载后删除整个安装目录`r`n`"否`"  = 仅卸载程序`r`n`"取消`" = 不卸载"
$caption = "卸载狸猫工具箱"
$result = [System.Windows.Forms.MessageBox]::Show($msg, $caption, [System.Windows.Forms.MessageBoxButtons]::YesNoCancel, [System.Windows.Forms.MessageBoxIcon]::Question)

if ($result -eq [System.Windows.Forms.DialogResult]::Cancel) {
    exit
}

if (Test-Path -LiteralPath $uninstaller) {
    Start-Process -FilePath $uninstaller -ArgumentList "/S" -Wait
}

if ($result -eq [System.Windows.Forms.DialogResult]::Yes) {
    Start-Sleep -Seconds 2
    if (Test-Path -LiteralPath $scriptDir) {
        Remove-Item -LiteralPath $scriptDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}
