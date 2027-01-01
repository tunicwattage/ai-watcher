"""GTK 3 status icon for desktops with an XEmbed tray."""
import os
import sys
import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk, GLib, Gdk

if not Gtk.init_check()[0]:
    sys.exit(1)

label = os.environ.pop("AW_PANEL_LABEL")
url = os.environ.pop("AW_PANEL_URL")
icon = Gtk.StatusIcon.new_from_icon_name("network-transmit-receive")
icon.set_title("AI Watcher")
icon.set_tooltip_text("AI Watcher — " + label)
menu = Gtk.Menu()

def open_dashboard(*_):
    Gtk.show_uri_on_window(None, url, Gdk.CURRENT_TIME)

def item(title, callback=None):
    row = Gtk.MenuItem.new_with_label(title)
    if callback:
        row.connect("activate", callback)
    else:
        row.set_sensitive(False)
    menu.append(row)

item("AI Watcher — " + label)
item("Open dashboard", open_dashboard)
item("Hide tray icon", lambda *_: Gtk.main_quit())
menu.show_all()
icon.connect("activate", open_dashboard)
icon.connect("popup-menu", lambda obj, button, time: menu.popup(
    None, None, Gtk.StatusIcon.position_menu, obj, button, time))
icon.set_visible(True)

def check_tray():
    if not icon.is_embedded():
        sys.exit(1)
    return False

GLib.timeout_add_seconds(4, check_tray)
Gtk.main()
