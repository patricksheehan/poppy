import os, shutil
v = os.environ['VARIANT']
def sub(p, a, b):
    s = open(p).read(); assert a in s, (p, a); open(p, 'w').write(s.replace(a, b))
sub('widget/PoppyWidget.swift', '        WidgetContent(', r'''        let _ = measure("draw \(family) \(entry.date.timeIntervalSince1970)")
        WidgetContent(''')
sub('widget/Provider.swift', '        var timing = Timing(', r'''        measure("load \(context.family)"); defer { measure("loaded \(context.family)") }
        var timing = Timing(''')
shutil.copy('Measure.swift.txt', 'widget/Measure.swift')
if v == 'half': sub('widget/Provider.swift', 'to: end, by: 60)', 'to: end, by: 120)')
if v == 'noimages': sub('widget/WidgetContent.swift', 'Image(mode.rawValue).renderingMode(.template).resizable()', 'Color.orange')
if v == 'nobuttons': sub('widget/WidgetContent.swift', '            buttons\n', '')
if v == 'location': sub('widget/Nearby.swift', 'place: Place(lat: 37.7650, lon: -122.4197, label: "x")', 'place: nil')
if v in ('bus', 'lightRail'): sub('widget/Choice.swift', 'else { return Choice() }', 'else { return Choice(selected: .%s) }' % v)
