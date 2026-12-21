package com.shsportsclub.senabhai;
import java.net.URI;

final class OriginPolicy {
    static final String HOST = "sena-bhai-exchange.onrender.com";
    static final String HOME = "https://" + HOST + "/";
    private OriginPolicy() {}
    static boolean https(String value) {
        if (value == null) return false;
        try {
            URI uri = URI.create(value);
            return "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                   && uri.getRawUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
        } catch (IllegalArgumentException ex) { return false; }
    }
    static boolean inside(String value) {
        return https(value) && HOST.equalsIgnoreCase(URI.create(value).getHost());
    }
}
