package pl.nextsteppro.climbing.config;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.HexFormat;
import java.util.regex.Pattern;

/**
 * Who a per-address limit counts. An IPv6 subscriber is handed a whole /64 and can use a new address
 * for every request, so the /64 stands for all of it (audit, 2026-12-22). IPv4 stays as it is.
 */
public final class ClientNetwork {

    private static final Pattern IPV6_LITERAL = Pattern.compile("[0-9A-Fa-f:.]{2,45}");

    private ClientNetwork() {
    }

    public static String key(String clientIp) {
        if (!clientIp.contains(":") || !IPV6_LITERAL.matcher(clientIp).matches()) {
            return clientIp;
        }
        try {
            // A literal of hex digits, colons and dots: parsed in place, no name resolution.
            byte[] bytes = InetAddress.getByName(clientIp).getAddress();
            return bytes.length == 16 ? HexFormat.of().formatHex(bytes, 0, 8) + "/64" : clientIp;
        } catch (UnknownHostException e) {
            return clientIp;
        }
    }
}
