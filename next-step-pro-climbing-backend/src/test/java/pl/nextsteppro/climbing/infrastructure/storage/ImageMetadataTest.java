package pl.nextsteppro.climbing.infrastructure.storage;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.zip.CRC32;

import static org.junit.jupiter.api.Assertions.*;

/** A small photo is stored as sent, so its metadata has to be removed separately. */
class ImageMetadataTest {

    private final ImageOptimizer optimizer = new ImageOptimizer();

    @Test
    void shouldStoreASmallPhotoWithoutItsGpsButWithItsOrientation() throws IOException {
        byte[] plain = jpeg();
        byte[] photo = withSegments(plain, exif(6), xmp());
        assertTrue(contains(photo, "GPSMARK") && contains(photo, "XMPMARK"), "the test photo carries the marks");

        byte[] stored = optimizer.optimize(new ByteArrayInputStream(photo), ".jpg").inputStream().readAllBytes();

        assertFalse(contains(stored, "GPSMARK"), "the GPS block was stored");
        assertFalse(contains(stored, "XMPMARK"), "the XMP block was stored");
        // The orientation segment, 36 bytes, right after the start marker: value 6 at offset 30.
        assertEquals(6, ByteBuffer.wrap(stored).getShort(2 + 28), "the photo would lie on its side");
        assertSamePixels(plain, stored);
    }

    @Test
    void shouldDropASecondImageAppendedToThePhoto() throws IOException {
        byte[] plain = jpeg();
        var both = new ByteArrayOutputStream();
        both.write(plain);
        both.write(withSegments(plain, exif(1)));

        byte[] stored = optimizer.optimize(new ByteArrayInputStream(both.toByteArray()), ".jpg")
            .inputStream().readAllBytes();

        assertFalse(contains(stored, "GPSMARK"));
        assertSamePixels(plain, stored);
    }

    @Test
    void shouldStoreAPngWithoutItsMetadataButWithItsOrientation() throws IOException {
        byte[] plain = TestImages.png();
        byte[] tiff = tiff(6);
        int afterHeader = 8 + 25;
        var photo = new ByteArrayOutputStream();
        photo.write(plain, 0, afterHeader);
        photo.write(pngChunk("eXIf", tiff));
        photo.write(pngChunk("tEXt", ascii("Comment\0TEXTMARK")));
        photo.write(pngChunk("iTXt", ascii("XML:com.adobe.xmp\0\0\0\0\0XMPMARK")));
        photo.write(pngChunk("caBX", ascii("PRIVATEMARK")));
        photo.write(pngChunk("gAMA", new byte[]{0, 0, (byte) 0xB1, (byte) 0x8F}));
        photo.write(plain, afterHeader, plain.length - afterHeader);
        photo.write(ascii("TRAILINGMARK"));

        byte[] stored = optimizer.optimize(new ByteArrayInputStream(photo.toByteArray()), ".png")
            .inputStream().readAllBytes();

        for (String mark : new String[]{"GPSMARK", "TEXTMARK", "XMPMARK", "PRIVATEMARK", "TRAILINGMARK"}) {
            assertFalse(contains(stored, mark), mark + " was stored");
        }
        assertTrue(contains(stored, "gAMA"), "the colours would shift");
        int exif = new String(stored, StandardCharsets.ISO_8859_1).indexOf("eXIf");
        assertEquals(6, ByteBuffer.wrap(stored).getShort(exif + 4 + 18), "the photo would lie on its side");
        assertSamePixels(plain, stored);
    }

    @Test
    void shouldStoreAWebpWithoutItsMetadataButWithItsOrientation() throws IOException {
        byte[] flags = new byte[10];
        flags[0] = 0x08 | 0x04 | 0x20; // EXIF, XMP and a colour profile
        byte[] stored = optimizer.optimize(new ByteArrayInputStream(webp(
            riffChunk("VP8X", flags), riffChunk("ICCP", ascii("PROFILE")), riffChunk("VP8 ", ascii("PIXELS")),
            riffChunk("EXIF", tiff(6)), riffChunk("XMP ", ascii("XMPMARK")), riffChunk("priv", ascii("PRIVATEMARK")))),
            ".webp").inputStream().readAllBytes();

        assertFalse(contains(stored, "GPSMARK"), "the GPS block was stored");
        assertFalse(contains(stored, "XMPMARK") || contains(stored, "PRIVATEMARK"));
        assertTrue(contains(stored, "PROFILE") && contains(stored, "PIXELS"));
        assertEquals(stored.length - 8, ByteBuffer.wrap(stored).order(ByteOrder.LITTLE_ENDIAN).getInt(4),
            "the container has to state its new length");
        assertEquals(0x08 | 0x20, stored[20], "the header announces only what is still inside");
        int exif = new String(stored, StandardCharsets.ISO_8859_1).indexOf("EXIF");
        assertEquals(6, ByteBuffer.wrap(stored).getShort(exif + 8 + 18), "the photo would lie on its side");
    }

    @Test
    void shouldAnnounceNoMetadataInAWebpThatKeepsNone() throws IOException {
        byte[] flags = new byte[10];
        flags[0] = 0x08 | 0x04;
        byte[] stored = optimizer.optimize(new ByteArrayInputStream(webp(
            riffChunk("VP8X", flags), riffChunk("VP8 ", ascii("PIXELS")), riffChunk("EXIF", tiff(1)))),
            ".webp").inputStream().readAllBytes();

        assertFalse(contains(stored, "EXIF"));
        assertEquals(0, stored[20]);
    }

    @Test
    void shouldStripAWebpThatWasCutShort() throws IOException {
        byte[] whole = webp(riffChunk("VP8 ", ascii("PIXELS")), riffChunk("EXIF", tiff(1)));
        byte[] cut = java.util.Arrays.copyOf(whole, whole.length - 2);
        byte[] stored = optimizer.optimize(new ByteArrayInputStream(cut), ".webp").inputStream().readAllBytes();

        assertFalse(contains(stored, "GPSMAR"));
        assertTrue(contains(stored, "PIXELS"));
    }

    @Test
    void shouldLeaveAnythingElseUntouched() {
        byte[] garbage = "not an image".getBytes(StandardCharsets.UTF_8);
        assertArrayEquals(garbage, JpegMetadata.strip(garbage));
        byte[] cutShort = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE1, 0x7F, 0x7F, 1};
        assertArrayEquals(cutShort, JpegMetadata.strip(cutShort));
    }

    private static byte[] jpeg() throws IOException {
        var image = new BufferedImage(64, 48, BufferedImage.TYPE_INT_RGB);
        var g = image.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, 40, 30);
        g.dispose();
        var out = new ByteArrayOutputStream();
        ImageIO.write(image, "jpg", out);
        return out.toByteArray();
    }

    private static byte[] withSegments(byte[] jpeg, byte[]... segments) throws IOException {
        var out = new ByteArrayOutputStream();
        out.write(jpeg, 0, 2);
        for (byte[] segment : segments) {
            out.write(segment);
        }
        out.write(jpeg, 2, jpeg.length - 2);
        return out.toByteArray();
    }

    private static byte[] exif(int orientation) {
        byte[] tiff = tiff(orientation);
        return ByteBuffer.allocate(4 + 6 + tiff.length)
            .putShort((short) 0xFFE1).putShort((short) (2 + 6 + tiff.length)).put(ascii("Exif\0\0")).put(tiff).array();
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }

    private static byte[] pngChunk(String type, byte[] body) {
        byte[] typed = ByteBuffer.allocate(4 + body.length).put(ascii(type)).put(body).array();
        var crc = new CRC32();
        crc.update(typed);
        return ByteBuffer.allocate(8 + typed.length).putInt(body.length).put(typed).putInt((int) crc.getValue()).array();
    }

    private static byte[] riffChunk(String type, byte[] body) {
        return ByteBuffer.allocate(8 + body.length + body.length % 2).order(ByteOrder.LITTLE_ENDIAN)
            .put(ascii(type)).putInt(body.length).put(body).array();
    }

    private static byte[] webp(byte[]... chunks) throws IOException {
        var body = new ByteArrayOutputStream();
        body.write(ascii("WEBP"));
        for (byte[] chunk : chunks) {
            body.write(chunk);
        }
        return riffChunk("RIFF", body.toByteArray());
    }

    private static byte[] tiff(int orientation) {
        byte[] gps = ascii("GPSMARK");
        ByteBuffer b = ByteBuffer.allocate(26 + gps.length);
        b.put((byte) 'M').put((byte) 'M').putShort((short) 42).putInt(8).putShort((short) 1);
        b.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientation).putShort((short) 0);
        b.putInt(0).put(gps);
        return b.array();
    }

    private static byte[] xmp() {
        byte[] body = "http://ns.adobe.com/xap/1.0/\0XMPMARK".getBytes(StandardCharsets.US_ASCII);
        return ByteBuffer.allocate(4 + body.length)
            .putShort((short) 0xFFE1).putShort((short) (2 + body.length)).put(body).array();
    }

    private static boolean contains(byte[] bytes, String text) {
        return new String(bytes, StandardCharsets.ISO_8859_1).contains(text);
    }

    private static void assertSamePixels(byte[] expected, byte[] actual) throws IOException {
        BufferedImage a = ImageIO.read(new ByteArrayInputStream(expected));
        BufferedImage b = ImageIO.read(new ByteArrayInputStream(actual));
        assertNotNull(b, "the stored photo no longer opens");
        for (int x = 0; x < a.getWidth(); x += 7) {
            for (int y = 0; y < a.getHeight(); y += 7) {
                assertEquals(a.getRGB(x, y), b.getRGB(x, y));
            }
        }
    }
}
