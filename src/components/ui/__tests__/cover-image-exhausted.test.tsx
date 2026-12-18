import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { CoverImage } from "@/components/ui/cover-image";

afterEach(cleanup);
const imgSrc = () => document.body.querySelector("img")?.getAttribute("src") ?? null;

describe("CoverImage: aviso de esgotamento (H5.2 1J)", () => {
  it("avisa uma vez, com a chave do conjunto, só quando todas falham", () => {
    const fn = vi.fn();
    render(<CoverImage urls={["a", "b"]} empty={false} onExhausted={fn} />);
    expect(fn).not.toHaveBeenCalled();
    fireEvent.error(document.body.querySelector("img")!);
    expect(imgSrc()).toBe("b");
    expect(fn).not.toHaveBeenCalled();
    fireEvent.error(document.body.querySelector("img")!);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("a|b");
  });

  it("sem URLs não avisa", () => {
    const fn = vi.fn();
    render(<CoverImage urls={[null, undefined, ""]} empty={false} onExhausted={fn} />);
    expect(fn).not.toHaveBeenCalled();
  });

  it("conjunto novo menor depois de falhas do anterior não conta como esgotado e começa na primeira URL", () => {
    const fn = vi.fn();
    const { rerender } = render(<CoverImage urls={["a", "b", "c"]} empty={false} onExhausted={fn} />);
    fireEvent.error(document.body.querySelector("img")!);
    fireEvent.error(document.body.querySelector("img")!);
    expect(imgSrc()).toBe("c");
    rerender(<CoverImage urls={["x"]} empty={false} onExhausted={fn} />);
    expect(imgSrc()).toBe("x");
    expect(fn).not.toHaveBeenCalled();
  });
});
