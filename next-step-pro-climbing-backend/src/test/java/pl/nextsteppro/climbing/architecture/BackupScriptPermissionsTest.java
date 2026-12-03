package pl.nextsteppro.climbing.architecture;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The nightly dumps on the server are owner-only.
 *
 * <p>They hold every client's record, health data included, and sit unencrypted in /backups until
 * rclone encrypts them on the way out. Under cron's default umask (022) every account on the box
 * could read them. The script cannot be run here (it needs docker, rclone and a root-owned /backups),
 * so this reads it: the umask has to come before the first file is written, and the directories have
 * to be closed too: the files archive is written by a container with its own umask, and the dumps
 * in milestones are made by hand, outside this script.
 */
class BackupScriptPermissionsTest {

    private static final Path SCRIPT = Path.of("../next-step-pro-climbing-hub/nsp-backup.sh");

    @Test
    void shouldWriteBackupsOwnerOnly() throws Exception {
        assertTrue(Files.isRegularFile(SCRIPT), "cannot locate the backup script at " + SCRIPT.toAbsolutePath());
        List<String> lines = Files.readAllLines(SCRIPT).stream()
            .map(String::strip)
            .filter(line -> !line.startsWith("#"))
            .toList();

        int umask = lines.indexOf("umask 077");
        int firstWrite = indexOfFirst(lines, "mkdir -p");
        assertTrue(umask >= 0, "the backup script must set umask 077");
        assertTrue(firstWrite > umask, "umask 077 must come before the first directory or file is created");
        assertTrue(lines.contains("chmod 700 /backups \"$DB_DIR\" \"$FILES_DIR\" \"$MILESTONE_DIR\""),
            "the backup directories must be closed to other accounts (chmod 700)");
    }

    private static int indexOfFirst(List<String> lines, String prefix) {
        for (int i = 0; i < lines.size(); i++) {
            if (lines.get(i).startsWith(prefix)) {
                return i;
            }
        }
        return -1;
    }
}
