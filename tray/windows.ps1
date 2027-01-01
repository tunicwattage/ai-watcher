$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$url = $env:AW_PANEL_URL
$label = $env:AW_PANEL_LABEL
Remove-Item Env:AW_PANEL_URL, Env:AW_PANEL_LABEL
$icon = New-Object System.Windows.Forms.NotifyIcon
try {
  $icon.Icon = [System.Drawing.SystemIcons]::Information
  $icon.Text = "AI Watcher - $label"
  $menu = New-Object System.Windows.Forms.ContextMenuStrip
  $menu.Items.Add($icon.Text).Enabled = $false
  $open = { Start-Process -FilePath $url }
  $menu.Items.Add('Open dashboard').add_Click($open)
  $menu.Items.Add('Hide tray icon').add_Click({ [System.Windows.Forms.Application]::ExitThread() })
  $icon.ContextMenuStrip = $menu
  $icon.add_DoubleClick($open)
  $icon.Visible = $true
  [System.Windows.Forms.Application]::Run()
} finally {
  $icon.Visible = $false
  $icon.Dispose()
}
