
import os
v=os.environ['VARIANT']
def sub(p,a,b):
    s=open(p).read(); assert a in s,(p,a); open(p,'w').write(s.replace(a,b))
P='widget/PoppyWidget.swift'
sub(P,'''    var body: some View {
        WidgetContent(''','''    var body: some View {
        let _ = measure("draw \(family) \(entry.date.timeIntervalSince1970)")
        WidgetContent(''')
sub('widget/Provider.swift','        var timing = Timing(','        measure("load \(context.family)"); defer { measure("loaded \(context.family)") }
        var timing = Timing(')
open('widget/Measure.swift','w').write('''
import Foundation
import os
let measureLog = Logger(subsystem: "tmp.measure", category: "m")
func measure(_ what: String) {
    var info = task_vm_info_data_t()
    var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
    _ = withUnsafeMutablePointer(to: &info) { $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) } }
    let now = Double(info.phys_footprint) / 1048576, peak = Double(info.ledger_phys_footprint_peak) / 1048576
    measureLog.notice("MEASURE \(getpid()) \(what, privacy: .public) now \(now) peak \(peak)")
}
''')
if v=='half': sub('widget/Provider.swift','to: end, by: 60)','to: end, by: 120)')
if v=='noimages': sub('widget/WidgetContent.swift','Image(mode.rawValue).renderingMode(.template).resizable()','Color.orange')
if v=='nobuttons': sub('widget/WidgetContent.swift','            buttons
','')
