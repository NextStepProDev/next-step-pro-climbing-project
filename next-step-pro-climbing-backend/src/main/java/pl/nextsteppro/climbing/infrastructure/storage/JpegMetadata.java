package pl.nextsteppro.climbing.infrastructure.storage;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;

/**
 * Removes private metadata from a JPEG without touching a pixel: EXIF (the GPS position, the
 * camera), XMP, IPTC, comments, and any second image appended after the picture.
 *
 * <p>The orientation stays. Browsers turn a phone photo by it, and re-encoding through ImageIO, which
 * ignores it, would leave the photo lying on its side.
 *
 * <p>Anything that is not a well-formed JPEG comes back unchanged.
 */
final class JpegMetadata {

    private static final byte[] EXIF = {'E', 'x', 'i', 'f', 0, 0};
    private static final byte[] MPF = "MPF\0".getBytes(StandardCharsets.US_ASCII);
    private static final int ORIENTATION_TAG = 0x0112;

    private JpegMetadata() {
    }

    static byte[] strip(byte[] jpeg) {
        if (jpeg.length < 4 || (jpeg[0] & 0xFF) != 0xFF || (jpeg[1] & 0xFF) != 0xD8) {
            return jpeg;
        }
        var out = new ByteArrayOutputStream(jpeg.length);
        out.write(jpeg, 0, 2);
        int pos = 2;
        while (pos + 3 < jpeg.length) {
            if ((jpeg[pos] & 0xFF) != 0xFF) {
                return jpeg;
            }
            int marker = jpeg[pos + 1] & 0xFF;
            if (marker == 0xFF) { // padding before a marker
                pos++;
                continue;
            }
            int length = ((jpeg[pos + 2] & 0xFF) << 8) | (jpeg[pos + 3] & 0xFF);
            int end = pos + 2 + length;
            if (length < 2 || end > jpeg.length) {
                return jpeg;
            }
            if (marker == 0xE1 && startsWith(jpeg, pos + 4, end, EXIF)) {
                int orientation = orientation(jpeg, pos + 4 + EXIF.length, end);
                if (orientation > 1) {
                    writeOrientation(out, orientation);
                }
            } else if (!isPrivate(jpeg, marker, pos + 4, end)) {
                out.write(jpeg, pos, end - pos);
            }
            pos = end;
            if (marker == 0xDA) { // the compressed picture runs until the next real marker
                int next = endOfScan(jpeg, pos);
                out.write(jpeg, pos, next - pos);
                pos = next;
            }
            if (pos + 1 < jpeg.length && (jpeg[pos] & 0xFF) == 0xFF && (jpeg[pos + 1] & 0xFF) == 0xD9) {
                out.write(jpeg, pos, 2);
                return out.toByteArray(); // whatever follows is another image, with its own metadata
            }
        }
        return jpeg;
    }

    private static boolean isPrivate(byte[] jpeg, int marker, int from, int end) {
        return marker == 0xE1 || marker == 0xED || marker == 0xFE
            || (marker == 0xE2 && startsWith(jpeg, from, end, MPF));
    }

    private static int endOfScan(byte[] jpeg, int from) {
        int i = from;
        while (i + 1 < jpeg.length) {
            int next = jpeg[i + 1] & 0xFF;
            // FF00 is a stuffed byte and FFD0..FFD7 are restart markers: both belong to the scan.
            if ((jpeg[i] & 0xFF) == 0xFF && next != 0x00 && next != 0xFF && (next < 0xD0 || next > 0xD7)) {
                return i;
            }
            i++;
        }
        return jpeg.length;
    }

    /** The EXIF orientation (1..8), or 1 when there is none or the block is damaged. */
    private static int orientation(byte[] jpeg, int from, int end) {
        try {
            ByteBuffer tiff = ByteBuffer.wrap(jpeg, from, end - from).slice();
            tiff.order(tiff.get(0) == 'I' ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN);
            int directory = tiff.getInt(4);
            int entries = tiff.getShort(directory) & 0xFFFF;
            for (int i = 0; i < entries; i++) {
                int entry = directory + 2 + 12 * i;
                if ((tiff.getShort(entry) & 0xFFFF) == ORIENTATION_TAG) {
                    int value = tiff.getShort(entry + 8) & 0xFFFF;
                    return value >= 1 && value <= 8 ? value : 1;
                }
            }
        } catch (IndexOutOfBoundsException e) {
            return 1;
        }
        return 1;
    }

    private static void writeOrientation(ByteArrayOutputStream out, int orientation) {
        ByteBuffer segment = ByteBuffer.allocate(36); // big-endian throughout
        segment.putShort((short) 0xFFE1).putShort((short) 34).put(EXIF);
        segment.put((byte) 'M').put((byte) 'M').putShort((short) 42).putInt(8);
        segment.putShort((short) 1);
        segment.putShort((short) ORIENTATION_TAG).putShort((short) 3).putInt(1);
        segment.putShort((short) orientation).putShort((short) 0);
        segment.putInt(0);
        out.write(segment.array(), 0, segment.capacity());
    }

    private static boolean startsWith(byte[] bytes, int from, int end, byte[] prefix) {
        if (end - from < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (bytes[from + i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }
}
