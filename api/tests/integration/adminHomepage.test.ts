import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LocalDiskStorage } from "../../src/core/storage/localDiskStorage.js";
import { adminCookie, createAdmin, fakePng } from "../helpers/admin.js";
import { testApp } from "../helpers/testApp.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "offer-finder-homepage-"));
const storage = new LocalDiskStorage(uploadDir, "http://api.test/uploads");
const app = () => testApp({ storage });
const fileFor = (url: string) => path.join(uploadDir, url.replace("http://api.test/uploads/", ""));

interface HomepageBody {
  heroImages: { id: string; url: string; width: number; height: number }[];
  showPeopleSharing: boolean;
}

let cookie = "";
beforeEach(async () => {
  await createAdmin();
  cookie = await adminCookie();
});
afterAll(() => rmSync(uploadDir, { recursive: true, force: true }));

const upload = async (png = fakePng(1200, 400)): Promise<HomepageBody> => {
  const res = await app()
    .post("/v1/admin/homepage/images")
    .set("Cookie", cookie)
    .attach("file", png, { filename: "hero.png", contentType: "image/png" })
    .expect(201);
  return res.body.data as HomepageBody;
};

describe("homepage banners", () => {
  it("starts with no banners and the people count shown", async () => {
    const res = await app().get("/v1/content/homepage").expect(200);
    expect(res.body.data).toEqual({ heroImages: [], showPeopleSharing: true });
    expect(res.headers["cache-control"]).toContain("public");
  });

  it("adds banners in order with their size, and the site sees them", async () => {
    await upload();
    const data = await upload(fakePng(1000, 500));
    expect(data.heroImages).toHaveLength(2);
    expect(data.heroImages[0]).toMatchObject({ width: 1200, height: 400 });
    expect(data.heroImages[1]).toMatchObject({ width: 1000, height: 500 });
    expect(existsSync(fileFor(data.heroImages[0]!.url))).toBe(true);

    const site = await app().get("/v1/content/homepage").expect(200);
    expect((site.body.data as HomepageBody).heroImages.map((i) => i.url)).toEqual(
      data.heroImages.map((i) => i.url),
    );
  });

  it("rejects images of the wrong shape", async () => {
    await app()
      .post("/v1/admin/homepage/images")
      .set("Cookie", cookie)
      .attach("file", fakePng(600, 1200), { filename: "tall.png", contentType: "image/png" })
      .expect(400);
  });

  it("reorders, hides the people count and removes a banner with its file", async () => {
    await upload();
    const { heroImages } = await upload(fakePng(1000, 500));
    const [first, second] = heroImages;

    const reordered = await app()
      .patch("/v1/admin/homepage")
      .set("Cookie", cookie)
      .send({ imageIds: [second!.id, first!.id], showPeopleSharing: false })
      .expect(200);
    expect(reordered.body.data).toMatchObject({
      heroImages: [{ id: second!.id }, { id: first!.id }],
      showPeopleSharing: false,
    });

    const removed = await app()
      .delete(`/v1/admin/homepage/images/${first!.id}`)
      .set("Cookie", cookie)
      .expect(200);
    expect((removed.body.data as HomepageBody).heroImages.map((i) => i.id)).toEqual([second!.id]);
    expect(existsSync(fileFor(first!.url))).toBe(false);
  });

  it("refuses a reorder that doesn't list exactly the current banners", async () => {
    await upload();
    await app()
      .patch("/v1/admin/homepage")
      .set("Cookie", cookie)
      .send({ imageIds: [] })
      .expect(400);
  });

  it("lets support admins read but not change it", async () => {
    await createAdmin({ email: "support@example.com", role: "support" });
    const support = await adminCookie("support@example.com");
    await app().get("/v1/admin/homepage").set("Cookie", support).expect(200);
    await app()
      .patch("/v1/admin/homepage")
      .set("Cookie", support)
      .send({ showPeopleSharing: false })
      .expect(403);
  });
});
