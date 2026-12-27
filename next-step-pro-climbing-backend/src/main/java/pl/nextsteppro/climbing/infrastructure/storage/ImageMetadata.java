package pl.nextsteppro.climbing.infrastructure.storage;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.zip.CRC32;

/**
 * Removes what an image says beyond its picture (where it was taken, with what, edited in what)
 * without touching a pixel. The orientation stays, see {@link ExifOrientation}.
 *
 * <p>PNG and WebP go by a list of what is KEPT: both formats let any program add blocks of its own,
 * and a list of what to remove would miss the next one.
 */
final class ImageMetadata {

    /** Optional PNG chunks that decide how the picture looks. The mandatory ones start with a capital. */
    private static final Set<String> PNG_KEPT = Set.of(
        "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "cICP", "mDCV", "cLLI", // colour
        "acTL", "fcTL", "fdAT"); // animation
    private static final Set<String> WEBP_KEPT = Set.of("VP8 ", "VP8L", "VP8X", "ALPH", "ICCP", "ANIM", "ANMF");

    private static final int PNG_SIGNATURE = 8;
    private static final int RIFF_HEADER = 12;
    private static final int WEBP_HAS_XMP = 0x04;
    private static final int WEBP_HAS_EXIF = 0x08;

    private ImageMetadata() {
    }

    /** Anything that is not one of the three image formats comes back unchanged. */
    static byte[] strip(byte[] image) {
        FileSignatures.Format format = FileSignatures.sniff(image);
        if (format == null) {
            return image;
        }
        return switch (format) {
            case JPEG -> JpegMetadata.strip(image);
            case PNG -> stripPng(image);
            case WEBP -> stripWebp(image);
            case PDF -> image;
        };
    }

    private static byte[] stripPng(byte[] png) {
        ByteBuffer in = ByteBuffer.wrap(png);
        var out = new ByteArrayOutputStream(png.length);
        out.write(png, 0, PNG_SIGNATURE);
        int pos = PNG_SIGNATURE;
        while (pos + 8 <= png.length) {
            String type = name(png, pos + 4);
            int body = pos + 8;
            int end = endOf(png, body, in.getInt(pos), 4);
            if (type.equals("eXIf")) {
                int orientation = ExifOrientation.read(png, body, end);
                if (orientation > 1) {
                    writePngExif(out, orientation);
                }
            } else if (Character.isUpperCase(type.charAt(0)) || PNG_KEPT.contains(type)) {
                out.write(png, pos, end - pos);
            }
            if (type.equals("IEND")) {
                break; // whatever follows is not part of the picture
            }
            pos = end;
        }
        return out.toByteArray();
    }

    private static void writePngExif(ByteArrayOutputStream out, int orientation) {
        byte[] tiff = ExifOrientation.tiff(orientation);
        byte[] typed = ByteBuffer.allocate(4 + tiff.length).put(ascii("eXIf")).put(tiff).array();
        var crc = new CRC32();
        crc.update(typed);
        out.writeBytes(ByteBuffer.allocate(8 + typed.length)
            .putInt(tiff.length).put(typed).putInt((int) crc.getValue()).array());
    }

    private static byte[] stripWebp(byte[] webp) {
        ByteBuffer in = ByteBuffer.wrap(webp).order(ByteOrder.LITTLE_ENDIAN);
        var out = new ByteArrayOutputStream(webp.length);
        out.write(webp, 0, RIFF_HEADER);
        int flagsAt = -1;
        boolean oriented = false;
        int pos = RIFF_HEADER;
        while (pos + 8 <= webp.length) {
            String type = name(webp, pos);
            int body = pos + 8;
            int size = in.getInt(pos + 4);
            int end = endOf(webp, body, size, size & 1);
            if (type.equals("EXIF")) {
                int from = name(webp, body).equals("Exif") ? body + 6 : body; // some programs keep the JPEG prefix
                int orientation = from < end ? ExifOrientation.read(webp, from, end) : 1;
                if (orientation > 1) {
                    byte[] tiff = ExifOrientation.tiff(orientation);
                    out.writeBytes(ByteBuffer.allocate(8 + tiff.length).order(ByteOrder.LITTLE_ENDIAN)
                        .put(ascii("EXIF")).putInt(tiff.length).put(tiff).array());
                    oriented = true;
                }
            } else if (WEBP_KEPT.contains(type)) {
                if (type.equals("VP8X") && end > body) {
                    flagsAt = out.size() + 8;
                }
                out.write(webp, pos, end - pos);
            }
            pos = end;
        }
        byte[] stripped = out.toByteArray();
        ByteBuffer.wrap(stripped).order(ByteOrder.LITTLE_ENDIAN).putInt(4, stripped.length - 8);
        if (flagsAt >= 0) {
            int flags = stripped[flagsAt] & ~(WEBP_HAS_EXIF | WEBP_HAS_XMP);
            stripped[flagsAt] = (byte) (oriented ? flags | WEBP_HAS_EXIF : flags);
        }
        return stripped;
    }

    /** Where a block of {@code size} bytes and its trailer stop; the end of the file when it was cut short. */
    private static int endOf(byte[] bytes, int body, int size, int trailer) {
        return (int) Math.min(bytes.length, body + Integer.toUnsignedLong(size) + trailer);
    }

    private static String name(byte[] bytes, int at) {
        return new String(bytes, at, Math.min(4, Math.max(0, bytes.length - at)), StandardCharsets.ISO_8859_1);
    }

    private static byte[] ascii(String text) {
        return text.getBytes(StandardCharsets.US_ASCII);
    }
}
