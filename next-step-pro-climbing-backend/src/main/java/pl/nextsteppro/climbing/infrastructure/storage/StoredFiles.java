package pl.nextsteppro.climbing.infrastructure.storage;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.IOException;

/**
 * Deletes a file whose loss must not undo the change that made it unneeded — a replaced
 * thumbnail, a removed block image. The row change has already happened; a file left behind is
 * collected by the orphan sweep, while an exception here would roll back an admin's edit.
 *
 * <p>The CMS services carried fourteen copies of this try/catch, each logging only the message,
 * which threw away the stack of exactly the failures someone would need to look into.
 *
 * <p>Static over the interface rather than a {@code default} method on {@link FileStorageService}:
 * tests mock that interface and verify {@code delete(...)}, and a default method on a mock does
 * nothing — every such verification would quietly stop seeing the call.
 */
public final class StoredFiles {

    private static final Logger log = LoggerFactory.getLogger(StoredFiles.class);

    private StoredFiles() {}

    /** @param what what the file was, for the log line ("old thumbnail", "block image") */
    public static void deleteQuietly(FileStorageService storage, String filename, @Nullable String folder, String what) {
        try {
            storage.delete(filename, folder);
        } catch (IOException | RuntimeException e) {
            log.warn("Could not delete {} {} from {}; the orphan sweep will collect it", what, filename, folder, e);
        }
    }
}
