package pl.nextsteppro.climbing.infrastructure.storage;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * The one EXIF value worth keeping. Browsers turn a phone photo by it, and re-encoding through
 * ImageIO, which ignores it, would leave the photo lying on its side.
 */
final class ExifOrientation {

    private static final int TAG = 0x0112;

    private ExifOrientation() {
    }

    /** The orientation (1..8) of the TIFF block in {@code bytes[from, end)}, or 1 when there is none or it is damaged. */
    static int read(byte[] bytes, int from, int end) {
        try {
            ByteBuffer tiff = ByteBuffer.wrap(bytes, from, end - from).slice();
            tiff.order(tiff.get(0) == 'I' ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN);
            int directory = tiff.getInt(4);
            int entries = tiff.getShort(directory) & 0xFFFF;
            for (int i = 0; i < entries; i++) {
                int entry = directory + 2 + 12 * i;
                if ((tiff.getShort(entry) & 0xFFFF) == TAG) {
                    int value = tiff.getShort(entry + 8) & 0xFFFF;
                    return value >= 1 && value <= 8 ? value : 1;
                }
            }
        } catch (IndexOutOfBoundsException e) {
            return 1;
        }
        return 1;
    }

    /** A TIFF block holding the orientation and nothing else. */
    static byte[] tiff(int orientation) {
        ByteBuffer block = ByteBuffer.allocate(26); // big-endian throughout
        block.put((byte) 'M').put((byte) 'M').putShort((short) 42).putInt(8);
        block.putShort((short) 1);
        block.putShort((short) TAG).putShort((short) 3).putInt(1);
        block.putShort((short) orientation).putShort((short) 0);
        block.putInt(0);
        return block.array();
    }
}
