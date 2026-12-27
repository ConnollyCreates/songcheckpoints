import SwiftUI
import UserNotifications

enum ListeningReminder {
    static let key = "weekly.listen"
    static func request(weekday: Int, hour: Int, minute: Int) -> UNNotificationRequest {
        let content = UNMutableNotificationContent()
        content.title = "Song Checkpoints"
        content.body = "Revisit a favorite moment or mark one you just found."
        content.sound = .default
        var when = DateComponents()
        when.weekday = weekday
        when.hour = hour
        when.minute = minute
        return UNNotificationRequest(identifier: key, content: content,
            trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: true))
    }
}

struct ReminderSection: View {
    @Environment(\.scenePhase) private var phase
    @AppStorage("weekly.weekday") private var weekday = 6
    @AppStorage("weekly.hour") private var hour = 18
    @AppStorage("weekly.minute") private var minute = 0
    @State private var enabled = false
    @State private var busy = false
    @State private var hint = ""
    private var center: UNUserNotificationCenter { .current() }
    private var date: Binding<Date> {
        Binding(get: { Calendar.current.date(bySettingHour: hour, minute: minute, second: 0, of: Date()) ?? Date() },
                set: { d in hour = Calendar.current.component(.hour, from: d); minute = Calendar.current.component(.minute, from: d) })
    }
    var body: some View {
        Section {
            Toggle("Weekly listening reminder", isOn: Binding(get: { enabled }, set: { schedule($0) }))
                .accessibilityIdentifier("weeklyReminder")
            if enabled {
                Picker("Day", selection: $weekday) {
                    ForEach(1...7, id: \.self) { day in Text(Calendar.current.weekdaySymbols[day-1]).tag(day) }
                }.onChange(of: weekday) { schedule(true) }
                DatePicker("Time", selection: date, displayedComponents: .hourAndMinute)
                    .onChange(of: hour*60+minute) { schedule(true) }
            }
        } footer: {
            Text(hint.isEmpty ? "Optional. One local alert each week. No tracking or song names." : hint)
        }
        .disabled(busy)
        .task(id: phase) {
            guard phase == .active, !busy else { return }
            let pending = await center.pendingNotificationRequests()
            let auth = await center.notificationSettings()
            if !busy {
                enabled = pending.contains { $0.identifier == ListeningReminder.key }
                if auth.authorizationStatus == .denied { hint = "Notifications are disabled in iPhone Settings." }
                else { hint = "" }
            }
        }
    }
    private func schedule(_ on: Bool) {
        guard !busy else { return }
        hint = ""
        if !on {
            center.removePendingNotificationRequests(withIdentifiers: [ListeningReminder.key])
            center.removeDeliveredNotifications(withIdentifiers: [ListeningReminder.key])
            enabled = false
            return
        }
        busy = true
        Task { @MainActor in
            defer { busy = false }
            do {
                guard try await center.requestAuthorization(options: [.alert, .sound]) else {
                    center.removePendingNotificationRequests(withIdentifiers: [ListeningReminder.key])
                    enabled = false
                    hint = "Allow notifications in iPhone Settings to use reminders."
                    return
                }
                try await center.add(ListeningReminder.request(weekday: weekday, hour: hour, minute: minute))
                enabled = true
            } catch {
                center.removePendingNotificationRequests(withIdentifiers: [ListeningReminder.key])
                enabled = false
                hint = "Could not schedule this reminder. Try again."
            }
        }
    }
}
