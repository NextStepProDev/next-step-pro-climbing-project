package pl.nextsteppro.climbing.infrastructure.storage;

import org.junit.jupiter.api.Test;

import java.io.IOException;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

class StoredFilesTest {

    private final FileStorageService storage = mock(FileStorageService.class);

    @Test
    void shouldDeleteThroughTheStorageServiceSoCallersAndMocksSeeIt() throws IOException {
        StoredFiles.deleteQuietly(storage, "a.jpg", "news", "thumbnail");

        verify(storage).delete("a.jpg", "news");
    }

    @Test
    void shouldNotLetAFailedDeleteUndoTheChangeThatMadeTheFileUnneeded() throws IOException {
        doThrow(new IOException("disk full")).when(storage).delete("a.jpg", "news");
        doThrow(new IllegalArgumentException("bad name")).when(storage).delete("b.jpg", "news");

        assertDoesNotThrow(() -> StoredFiles.deleteQuietly(storage, "a.jpg", "news", "thumbnail"));
        assertDoesNotThrow(() -> StoredFiles.deleteQuietly(storage, "b.jpg", "news", "block image"));
    }
}
