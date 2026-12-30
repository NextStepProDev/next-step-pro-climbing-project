package pl.nextsteppro.climbing.api;

import org.springframework.data.domain.PageRequest;

/**
 * A page request built from what a client sent: a negative page is the first one, a size is
 * 1 to {@link #MAX_SIZE}, and the offset stays within the int the database driver takes (past it
 * Spring Data throws, which was a 500 for {@code ?page=2147483647}).
 */
public final class Paging {

    public static final int MAX_SIZE = 100;

    private Paging() {}

    public static PageRequest of(int page, int size) {
        int safeSize = Math.clamp(size, 1, MAX_SIZE);
        return PageRequest.of(Math.clamp(page, 0, Integer.MAX_VALUE / safeSize - 1), safeSize);
    }
}
