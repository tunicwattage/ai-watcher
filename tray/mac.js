// Run under macOS JavaScript for Automation with AppKit.
ObjC.import('Cocoa')
const environment = $.NSProcessInfo.processInfo.environment
const link = environment.objectForKey('AW_PANEL_URL')
const label = ObjC.unwrap(environment.objectForKey('AW_PANEL_LABEL'))
const app = $.NSApplication.sharedApplication
app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
ObjC.registerSubclass({
  name: 'WatcherMenuActions',
  methods: {
    'openPanel:': {types:['void',['id']],implementation:function () {
      $.NSWorkspace.sharedWorkspace.openURL($.NSURL.URLWithString(link))
    }},
    'hideIcon:': {types:['void',['id']],implementation:function () {
      app.terminate(null)
    }}
  }
})
const target = $.WatcherMenuActions.alloc.init
const status = $.NSStatusBar.systemStatusBar.statusItemWithLength($.NSVariableStatusItemLength)
status.button.title = 'AW'
const menu = $.NSMenu.alloc.initWithTitle('AI Watcher')
function item(title, action) {
  const row = $.NSMenuItem.alloc.initWithTitleActionKeyEquivalent(title,action,'')
  row.target = target
  menu.addItem(row)
}
item('AI Watcher — '+label,null)
item('Open dashboard','openPanel:')
item('Hide tray icon','hideIcon:')
status.menu = menu
app.run
