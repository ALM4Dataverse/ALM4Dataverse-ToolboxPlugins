import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductBrand } from "../src/components/ProductBrand";

describe("ProductBrand", () => {
    it("shows the marketplace name alongside the square product icon", () => {
        const { container } = render(<ProductBrand />);

        expect(screen.getByText("ALM4Dataverse Setup and Dashboard")).toBeInTheDocument();
        expect(container.querySelector(".brand-icon")).toHaveAttribute("src", "./icon/alm4dataverse.svg");
    });
});
