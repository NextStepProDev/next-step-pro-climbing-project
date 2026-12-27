package pl.nextsteppro.climbing.infrastructure.storage;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.multipart.MultipartFile;
import pl.nextsteppro.climbing.infrastructure.i18n.LocalizedMessage;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class LocalFileStorageServiceTest {

    @TempDir
    Path tempDir;

    private LocalFileStorageService service;

    @BeforeEach
    void setUp() {
        service = new LocalFileStorageService(tempDir.toString(), 0, new ImageOptimizer());
    }

    @AfterEach
    void tearDown() throws IOException {
        // Cleanup test files
        if (Files.exists(tempDir)) {
            Files.walk(tempDir)
                    .sorted((a, b) -> b.compareTo(a)) // Delete files before directories
                    .forEach(path -> {
                        try {
                            Files.deleteIfExists(path);
                        } catch (IOException e) {
                            // Ignore cleanup errors
                        }
                    });
        }
    }

    @Test
    void shouldStoreFileWithValidImage() throws IOException {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.jpg",
                "image/jpeg",
                content
        );

        // When
        String filename = service.store(file, "instructors");

        // Then
        assertNotNull(filename);
        assertTrue(filename.matches("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\\.jpg$"),
                "Filename should match UUID.jpg pattern");
        assertTrue(service.exists(filename, "instructors"));
    }

    @Test
    void shouldRejectFileExceedingSizeLimit() {
        // Given: 11MB file (limit is 10MB)
        byte[] content = new byte[11 * 1024 * 1024];
        MultipartFile file = new MockMultipartFile(
                "file",
                "large.jpg",
                "image/jpeg",
                content
        );

        // When & Then
        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> service.store(file, "instructors")
        );
        assertEquals("file.too.large.max", exception.getMessage());
    }

    @Test
    void shouldRejectInvalidContentType() {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.txt",
                "text/plain",
                content
        );

        // When & Then
        IllegalArgumentException exception = assertThrows(
                IllegalArgumentException.class,
                () -> service.store(file, "instructors")
        );
        assertEquals("file.type.images", exception.getMessage());
    }

    @Test
    void shouldRejectPathTraversalInFolder() {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.jpg",
                "image/jpeg",
                content
        );

        // When & Then
        assertThrows(IllegalArgumentException.class,
                () -> service.store(file, "../etc"));
        assertThrows(IllegalArgumentException.class,
                () -> service.store(file, "folder/subfolder"));
        assertThrows(IllegalArgumentException.class,
                () -> service.store(file, "UPPERCASE"));
    }

    @Test
    void shouldAcceptValidFolderNames() throws IOException {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.jpg",
                "image/jpeg",
                content
        );

        // When & Then - should not throw
        assertDoesNotThrow(() -> service.store(file, "instructors"));
        assertDoesNotThrow(() -> service.store(file, "gallery"));
        assertDoesNotThrow(() -> service.store(file, "photos"));
    }

    @Test
    void shouldGetInputStreamForExistingFile() throws IOException {
        // Given
        byte[] content = TestImages.png();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.png",
                "image/png",
                content
        );
        String filename = service.store(file, "gallery");

        // When
        InputStream inputStream = service.getInputStream(filename, "gallery");

        // Then
        assertNotNull(inputStream);
        byte[] readContent = inputStream.readAllBytes();
        assertArrayEquals(content, readContent);
        inputStream.close();
    }

    @Test
    void shouldGetCorrectFileSize() throws IOException {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.jpg",
                "image/jpeg",
                content
        );
        String filename = service.store(file, "instructors");

        // When
        long size = service.getFileSize(filename, "instructors");

        // Then
        assertEquals(content.length, size);
    }

    @Test
    void shouldReturnNegativeOneForNonExistentFileSize() {
        // Given
        String fakeFilename = UUID.randomUUID() + ".jpg";

        // When
        long size = service.getFileSize(fakeFilename, "instructors");

        // Then
        assertEquals(-1, size);
    }

    @Test
    void shouldRejectInvalidFilenameFormat() {
        // When & Then
        assertThrows(IllegalArgumentException.class,
                () -> service.exists("../../etc/passwd", "instructors"),
                "Should reject path traversal");

        assertThrows(IllegalArgumentException.class,
                () -> service.exists("invalid-name.jpg", "instructors"),
                "Should reject non-UUID filename");

        assertThrows(IllegalArgumentException.class,
                () -> service.exists("test.exe", "instructors"),
                "Should reject non-image extension");

        assertThrows(IllegalArgumentException.class,
                () -> service.exists("", "instructors"),
                "Should reject empty filename");
    }

    @Test
    void shouldAcceptValidFilenameFormats() throws IOException {
        // Given - create actual file first
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile("file", "test.jpg", "image/jpeg", content);
        String filename = service.store(file, "instructors");

        // When & Then - should not throw
        assertDoesNotThrow(() -> service.exists(filename, "instructors"));
        assertTrue(service.exists(filename, "instructors"));
    }

    @Test
    void shouldKeepTheFileWhenTheTransactionThatDeletedItRollsBack() throws IOException {
        // A row change that rolls back must find its file still there: deleting at once left a
        // thumbnail, photo or attachment row pointing at bytes that were already gone.
        String filename = service.store(new MockMultipartFile("file", "t.jpg", "image/jpeg", TestImages.jpeg()), "gallery");
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            service.delete(filename, "gallery");
            assertTrue(service.exists(filename, "gallery"), "Nothing may be unlinked before the commit");

            org.springframework.transaction.support.TransactionSynchronizationUtils.invokeAfterCompletion(
                org.springframework.transaction.support.TransactionSynchronizationManager.getSynchronizations(),
                org.springframework.transaction.support.TransactionSynchronization.STATUS_ROLLED_BACK);
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
        assertTrue(service.exists(filename, "gallery"), "A rollback keeps the file");
    }

    @Test
    void shouldDeleteTheFileOnceTheTransactionCommits() throws IOException {
        String filename = service.store(new MockMultipartFile("file", "t.jpg", "image/jpeg", TestImages.jpeg()), "gallery");
        org.springframework.transaction.support.TransactionSynchronizationManager.initSynchronization();
        try {
            service.delete(filename, "gallery");
            assertTrue(service.exists(filename, "gallery"));

            org.springframework.transaction.support.TransactionSynchronizationUtils.triggerAfterCommit();
        } finally {
            org.springframework.transaction.support.TransactionSynchronizationManager.clearSynchronization();
        }
        assertFalse(service.exists(filename, "gallery"), "After the commit the file goes");
    }

    @Test
    void shouldDeleteExistingFile() throws IOException {
        // Given
        byte[] content = TestImages.jpeg();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.jpg",
                "image/jpeg",
                content
        );
        String filename = service.store(file, "gallery");
        assertTrue(service.exists(filename, "gallery"));

        // When
        service.delete(filename, "gallery");

        // Then
        assertFalse(service.exists(filename, "gallery"));
    }

    @Test
    void shouldNotThrowWhenDeletingNonExistentFile() {
        // Given
        String fakeFilename = UUID.randomUUID() + ".jpg";

        // When & Then - should not throw
        assertDoesNotThrow(() -> service.delete(fakeFilename, "instructors"));
    }

    @Test
    void shouldHandleFilesWithoutFolder() throws IOException {
        // Given
        byte[] content = TestImages.webp();
        MultipartFile file = new MockMultipartFile(
                "file",
                "test.webp",
                "image/webp",
                content
        );

        // When
        String filename = service.store(file, null);

        // Then
        assertTrue(service.exists(filename, null));
        long size = service.getFileSize(filename, null);
        assertEquals(content.length, size);
    }

    /** The stored name used to repeat the sent one, so this photo was saved and could never be opened. */
    @Test
    void shouldNameTheFileAfterItsContentWhenItCameWithoutAnExtension() throws IOException {
        MultipartFile file = new MockMultipartFile("file", "photo", "image/jpeg", TestImages.jpeg());

        for (String filename : new String[]{service.store(file, "gallery"), service.storeDocument(file, "gallery")}) {
            assertTrue(filename.endsWith(".jpg"), filename);
            assertTrue(service.exists(filename, "gallery"));
        }
    }

    @Test
    void shouldSupportAllAllowedImageFormats() throws IOException {
        // Given & When & Then
        String[] formats = {"image/jpeg", "image/png", "image/webp"};
        String[] extensions = {".jpg", ".png", ".webp"};

        for (int i = 0; i < formats.length; i++) {
            byte[] content = switch (formats[i]) {
                case "image/png" -> TestImages.png();
                case "image/webp" -> TestImages.webp();
                default -> TestImages.jpeg();
            };
            String ext = extensions[i];
            MultipartFile file = new MockMultipartFile(
                    "file",
                    "test" + ext,
                    formats[i],
                    content
            );

            String filename = service.store(file, "gallery");
            assertTrue(filename.endsWith(ext), "Should preserve extension: " + ext);
            assertTrue(service.exists(filename, "gallery"));
        }
    }

    // ========== storeDocument (PDF + images) ==========

    @Test
    void shouldStorePdfDocumentWithoutOptimization() throws IOException {
        // Given
        MultipartFile file = new MockMultipartFile(
                "file", "plan.pdf", "application/pdf", TestImages.pdf());

        // When
        String filename = service.storeDocument(file, "training");

        // Then: stored as .pdf, retrievable and deletable through the strict-format guards
        assertTrue(filename.endsWith(".pdf"));
        assertTrue(service.exists(filename, "training"));
        assertTrue(service.getFileSize(filename, "training") > 0);
        service.delete(filename, "training");
        assertFalse(service.exists(filename, "training"));
    }

    @Test
    void shouldStoreImageDocument() throws IOException {
        MultipartFile file = new MockMultipartFile(
                "file", "photo.png", "image/png", TestImages.png());
        String filename = service.storeDocument(file, "training");
        assertTrue(service.exists(filename, "training"));
    }

    @Test
    void shouldRejectDocumentWithDisallowedType() {
        MultipartFile file = new MockMultipartFile(
                "file", "notes.txt", "text/plain", "hello".getBytes());
        assertThrows(IllegalArgumentException.class, () -> service.storeDocument(file, "training"));
    }

    @Test
    void shouldRejectDocumentExceedingMaxSize() {
        byte[] tooBig = new byte[11 * 1024 * 1024];
        MultipartFile file = new MockMultipartFile("file", "big.pdf", "application/pdf", tooBig);
        assertThrows(IllegalArgumentException.class, () -> service.storeDocument(file, "training"));
    }

    @Test
    void shouldRefuseANewFileWhenTheDiskIsNearlyFull(@TempDir Path disk) {
        LocalFileStorageService full = new LocalFileStorageService(disk.toString(), 1_000_000_000L, new ImageOptimizer());
        MockMultipartFile pdf = new MockMultipartFile("file", "a.pdf", "application/pdf", "%PDF-1.7 x".getBytes());

        assertThrows(LocalizedMessage.Conflict.class, () -> full.storeDocument(pdf, "training"));
        assertThrows(LocalizedMessage.Conflict.class, () -> full.storeAttachment(pdf, "contactfiles", 1024));
        assertDoesNotThrow(() -> service.storeDocument(pdf, "training"));
    }
}
