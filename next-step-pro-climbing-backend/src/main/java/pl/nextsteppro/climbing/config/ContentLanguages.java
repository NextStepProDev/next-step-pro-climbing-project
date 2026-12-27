package pl.nextsteppro.climbing.config;

import java.util.List;

public final class ContentLanguages {

    public static final List<String> ALL = List.of("pl", "en", "es");

    private ContentLanguages() {}

    /** For a public list, whose language is its cache key: whatever a visitor invents reads as Polish. */
    public static String orPolish(String requested) {
        return ALL.contains(requested) ? requested : "pl";
    }
}
