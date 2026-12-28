import AVFoundation
import CryptoKit
import Foundation

struct AudioFile: Identifiable, Hashable, Sendable {
    let url: URL
    var key: String { "file:" + url.deletingLastPathComponent().lastPathComponent }
    var id: String { key }
    var title: String { url.deletingPathExtension().lastPathComponent }
}

/// Keep a private copy so Files / iCloud access is only needed during import.
/// The directory is the digest of the bytes. Re-importing a renamed recording
/// finds its saved cues, and two unrelated songs may have the same filename.
struct AudioFiles: Sendable {
    static let shared = AudioFiles(directory: URL.applicationSupportDirectory
        .appendingPathComponent("Audio", isDirectory: true))

    let directory: URL

    enum ImportError: LocalizedError {
        case unreadable
        case missing
        var errorDescription: String? {
            switch self {
            case .unreadable:
                return "Choose an unprotected audio file such as an MP3, M4A or WAV. Download it in Files first."
            case .missing:
                return "The local recording is missing. Import the same file again to restore its checkpoints."
            }
        }
    }

    func songs() throws -> [AudioFile] {
        let fm = FileManager.default
        guard fm.fileExists(atPath: directory.path) else { return [] }
        let folders = try fm.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil,
                                                 options: .skipsHiddenFiles)
        return folders.compactMap(recording(in:)).sorted {
            $0.title.localizedStandardCompare($1.title) == .orderedAscending
        }
    }

    private func recording(in folder: URL) -> AudioFile? {
        guard folder.lastPathComponent.count == 64,
              folder.lastPathComponent.allSatisfy(\.isHexDigit),
              let contents = try? FileManager.default.contentsOfDirectory(
                at: folder, includingPropertiesForKeys: [.isRegularFileKey], options: .skipsHiddenFiles),
              let url = contents.first(where: { (try? $0.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true })
        else { return nil }
        return AudioFile(url: url)
    }

    func importFile(_ source: URL) async throws -> AudioFile {
        let fm = FileManager.default
        let accessing = source.startAccessingSecurityScopedResource()
        defer { if accessing { source.stopAccessingSecurityScopedResource() } }
        let staging = directory.appendingPathComponent(".import-\(UUID().uuidString)", isDirectory: true)
        try fm.createDirectory(at: staging, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: staging) }
        let copy = staging.appendingPathComponent(source.lastPathComponent)
        // A coordinated read asks file providers to materialize cloud-backed content.
        var coordinationError: NSError?
        var copyError: Error?
        NSFileCoordinator().coordinate(readingItemAt: source, options: .withoutChanges, error: &coordinationError) { url in
            do { try fm.copyItem(at: url, to: copy) } catch { copyError = error }
        }
        if let error = coordinationError ?? (copyError as NSError?) { throw error }

        let asset = AVURLAsset(url: copy)
        guard let meta = try? await asset.load(.isPlayable, .hasProtectedContent, .duration),
              meta.0, !meta.1, meta.2.seconds.isFinite, meta.2.seconds > 0,
              let audio = try? await asset.loadTracks(withMediaType: .audio), !audio.isEmpty else {
            throw ImportError.unreadable
        }
        let file = try FileHandle(forReadingFrom: copy)
        defer { try? file.close() }
        var digest = SHA256()
        while let data = try file.read(upToCount: 1_048_576), !data.isEmpty {
            try Task.checkCancellation()
            digest.update(data: data)
        }
        let identifier = digest.finalize().map { String(format: "%02x", $0) }.joined()
        let folder = directory.appendingPathComponent(identifier, isDirectory: true)
        if let existing = recording(in: folder) { return existing }
        try fm.moveItem(at: staging, to: folder)
        return AudioFile(url: folder.appendingPathComponent(copy.lastPathComponent))
    }

    func remove(_ song: AudioFile) throws {
        let folder = song.url.deletingLastPathComponent()
        guard folder.deletingLastPathComponent().standardizedFileURL.path == directory.standardizedFileURL.path,
              recording(in: folder)?.url.standardizedFileURL.path == song.url.standardizedFileURL.path else {
            throw ImportError.missing
        }
        try FileManager.default.removeItem(at: folder)
    }
}
