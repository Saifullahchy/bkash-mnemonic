import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LocalDiskStorage } from "../../src/core/storage/localDiskStorage.js";
import { CampaignModel } from "../../src/modules/campaign/campaign.model.js";
import { adminCookie, createAdmin, fakePng } from "../helpers/admin.js";
import { createCampaign, createTerms, daysFrom, NOW } from "../helpers/factories.js";
import { loginAs, testApp } from "../helpers/testApp.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "offer-finder-bangla-"));
const storage = new LocalDiskStorage(uploadDir, "http://api.test/uploads");
const app = () => testApp({ storage });
const fileFor = (url: string) => path.join(uploadDir, url.replace("http://api.test/uploads/", ""));

let cookie = "";
beforeEach(async () => {
  await createAdmin();
  cookie = await adminCookie();
});
afterAll(() => rmSync(uploadDir, { recursive: true, force: true }));

const BANGLA = {
  name: "ফুডি ফুড ফেয়ার",
  offerTitle: "খাবারের অর্ডারে ২০০ টাকা ছাড়",
  description: "৩৯৯ টাকার অর্ডারে ১০০ টাকা ছাড়।",
  rewardTitle: "আইফোন ১৮ প্রো",
  rewardHeadline: "আপনি জিততে পারেন একটি",
  validityLabel: "৩ ডিসেম্বর পর্যন্ত",
  termsHtml: "<p>শুধু ঢাকায় প্রযোজ্য।</p>",
};

const patchCampaign = (id: string, body: Record<string, unknown>) =>
  app().patch(`/v1/admin/campaigns/${id}`).set("Cookie", cookie).send(body);

interface OfferBody {
  title: string;
  subtitle: string;
  description: string;
  validityLabel: string;
  termsHtml: string | null;
  reward: { title: string; headline: string };
}
const offers = async (query = "") =>
  (await app().get(`/v1/campaigns${query}`).expect(200)).body.data as OfferBody[];

describe("campaign texts in Bangla", () => {
  it("returns the Bangla texts for ?lang=bn and the default ones otherwise", async () => {
    const campaign = await createCampaign({ name: "Foodi Food Fair" });
    const saved = await patchCampaign(campaign.id, { bn: BANGLA }).expect(200);
    expect(saved.body.data.bn).toEqual(BANGLA);
    expect(saved.body.data.name).toBe("Foodi Food Fair");

    const [bangla] = await offers("?lang=bn");
    expect(bangla).toMatchObject({
      title: BANGLA.name,
      subtitle: BANGLA.offerTitle,
      description: BANGLA.description,
      validityLabel: BANGLA.validityLabel,
      termsHtml: BANGLA.termsHtml,
      reward: { title: BANGLA.rewardTitle, headline: BANGLA.rewardHeadline },
    });

    for (const query of ["", "?lang=en", "?lang=fr"]) {
      const [english] = await offers(query);
      expect(english).toMatchObject({
        title: "Foodi Food Fair",
        subtitle: "Tk 200 discount",
        validityLabel: "Runs until 3 December 2026",
        termsHtml: null,
        reward: { title: "iPhone 18 Pro", headline: "You could win an" },
      });
    }

    const one = await app().get(`/v1/campaigns/${campaign.id}?lang=bn`).expect(200);
    expect(one.body.data.title).toBe(BANGLA.name);
    expect(one.headers["cache-control"]).toContain("public");
  });

  it("falls back to the default text for each field without a Bangla version", async () => {
    const campaign = await createCampaign({ name: "Foodi Food Fair" });
    await patchCampaign(campaign.id, { bn: { name: BANGLA.name } }).expect(200);

    const [offer] = await offers("?lang=bn");
    expect(offer).toMatchObject({
      title: BANGLA.name,
      subtitle: "Tk 200 discount",
      description: "Description",
      reward: { title: "iPhone 18 Pro", headline: "আপনি জিততে পারেন" },
    });
  });

  it("keeps campaigns saved before Bangla content existed working", async () => {
    const campaign = await createCampaign({ name: "Old Campaign" });
    await CampaignModel.collection.updateOne({ _id: campaign._id }, { $unset: { bn: "" } });

    const [offer] = await offers("?lang=bn");
    expect(offer).toMatchObject({ title: "Old Campaign", subtitle: "Tk 200 discount" });

    const admin = await app()
      .get(`/v1/admin/campaigns/${campaign.id}`)
      .set("Cookie", cookie)
      .expect(200);
    expect(admin.body.data.bn).toMatchObject({ name: "", termsHtml: "" });
  });

  it("translates an auto-generated validity label but keeps a custom one", async () => {
    // Ends 3 Dec 23:59 Dhaka time, so the stored label is the auto-generated one.
    const auto = await createCampaign({ slug: "auto", endAt: new Date("2026-12-03T18:00:00Z") });
    const custom = await createCampaign({ slug: "custom", sortOrder: 1 });
    await CampaignModel.updateOne(
      { _id: custom._id },
      { "schedule.validityLabel": "While stocks last" },
    );

    const list = await offers("?lang=bn");
    expect(list.map((o) => o.validityLabel)).toEqual([
      "চলবে ৩ ডিসেম্বর ২০২৬ পর্যন্ত",
      "While stocks last",
    ]);
    expect((await offers("")).map((o) => o.validityLabel)).toEqual([
      "Runs until 3 December 2026",
      "While stocks last",
    ]);
    // The saved label stays the automatic marker; only what visitors see changes.
    expect(auto.schedule.validityLabel).toBe("Valid until 3 Dec");
  });

  it("changes one Bangla field without wiping the others, and clears with an empty value", async () => {
    const campaign = await createCampaign();
    await patchCampaign(campaign.id, { bn: BANGLA }).expect(200);
    const res = await patchCampaign(campaign.id, { bn: { offerTitle: "", termsHtml: "<p></p>" } });
    expect(res.body.data.bn).toEqual({ ...BANGLA, offerTitle: "", termsHtml: "" });
  });

  it("sanitises Bangla terms and accepts Bangla fields on create", async () => {
    const res = await app()
      .post("/v1/admin/campaigns")
      .set("Cookie", cookie)
      .send({
        name: "Winter Deals",
        merchantName: "Bata",
        offerTitle: "Flat 20% off",
        reward: { title: "Gift card" },
        schedule: {
          startAt: daysFrom(NOW, 1).toISOString(),
          endAt: daysFrom(NOW, 10).toISOString(),
        },
        bn: { name: "শীতের অফার", termsHtml: "<p>শর্ত</p><script>alert(1)</script>" },
      })
      .expect(201);
    expect(res.body.data.bn).toMatchObject({
      name: "শীতের অফার",
      offerTitle: "",
      termsHtml: "<p>শর্ত</p>",
    });
    await patchCampaign(res.body.data.id as string, { bn: { unknown: "x" } }).expect(400);
  });

  it("uses the language on the shared-link page and in the sharing activity", async () => {
    const campaign = await createCampaign({ name: "Foodi Food Fair" });
    await patchCampaign(campaign.id, { bn: BANGLA }).expect(200);
    const session = await loginAs();
    const link = await app()
      .put(`/v1/campaigns/${campaign.id}/link`)
      .set("Cookie", session.cookie)
      .expect(201);
    const code = link.body.data.code as string;

    const bangla = await app().get(`/v1/share/${code}?lang=bn`).expect(200);
    expect(bangla.body.data.offer).toMatchObject({
      title: BANGLA.name,
      reward: { title: BANGLA.rewardTitle },
    });
    expect(bangla.body.data.openToken).toEqual(expect.any(String));
    const english = await app().get(`/v1/share/${code}`).expect(200);
    expect(english.body.data.offer.title).toBe("Foodi Food Fair");

    const labelFor = async (query: string) =>
      (await app().get(`/v1/me/activity${query}`).set("Cookie", session.cookie).expect(200)).body
        .data[0].label as string;
    // The activity label is the offer card title, in the language asked for.
    expect(await labelFor("?lang=bn")).toBe(BANGLA.name);
    expect(await labelFor("")).toBe("Foodi Food Fair");
  });
});

describe("terms in Bangla", () => {
  const save = (body: Record<string, unknown>) =>
    app().put("/v1/admin/content/terms").set("Cookie", cookie).send(body);
  const base = { title: "Terms & Conditions", summary: "Summary", html: "<p>Rules</p>" };

  it("serves the Bangla terms for ?lang=bn, each field falling back on its own", async () => {
    const saved = await save({
      ...base,
      baseVersion: null,
      bn: { title: "শর্তাবলী", html: "<p>নিয়ম</p><script>x</script>" },
    }).expect(200);
    expect(saved.body.data.bn).toEqual({ title: "শর্তাবলী", summary: "", html: "<p>নিয়ম</p>" });

    const bangla = await app().get("/v1/content/terms?lang=bn").expect(200);
    expect(bangla.body.data).toMatchObject({
      title: "শর্তাবলী",
      summary: "Summary",
      html: "<p>নিয়ম</p>",
    });
    expect(bangla.headers["cache-control"]).toContain("public");

    const english = await app().get("/v1/content/terms").expect(200);
    expect(english.body.data).toMatchObject({ ...base });
    expect(english.body.data).not.toHaveProperty("bn");
  });

  it("shows the default terms in Bangla mode when no Bangla version was written", async () => {
    await createTerms(); // a version saved before Bangla content existed
    const res = await app().get("/v1/content/terms?lang=bn").expect(200);
    expect(res.body.data.title).toBe("Terms & Conditions");
    expect(res.body.data.html).toContain("Eligibility");

    const admin = await app().get("/v1/admin/content/terms").set("Cookie", cookie).expect(200);
    expect(admin.body.data.bn).toEqual({ title: "", summary: "", html: "" });
  });

  it("restores a version together with its Bangla text", async () => {
    await save({ ...base, baseVersion: null, bn: { title: "প্রথম" } }).expect(200);
    await save({ ...base, baseVersion: 1, bn: { title: "দ্বিতীয়" } }).expect(200);
    await app()
      .post("/v1/admin/content/terms/restore")
      .set("Cookie", cookie)
      .send({ version: 1 })
      .expect(200);
    const res = await app().get("/v1/content/terms?lang=bn").expect(200);
    expect(res.body.data.title).toBe("প্রথম");
  });
});

interface AdminHomepage {
  heroImages: {
    id: string;
    url: string;
    width: number;
    bn: { url: string; width: number } | null;
  }[];
}

describe("homepage banners in Bangla", () => {
  const addBanner = async (png = fakePng(1200, 400)) =>
    (
      await app()
        .post("/v1/admin/homepage/images")
        .set("Cookie", cookie)
        .attach("file", png, { filename: "hero.png", contentType: "image/png" })
        .expect(201)
    ).body.data as AdminHomepage;
  const setBangla = (id: string, png = fakePng(1000, 400)) =>
    app()
      .put(`/v1/admin/homepage/images/${id}/bn`)
      .set("Cookie", cookie)
      .attach("file", png, { filename: "hero-bn.png", contentType: "image/png" });
  const siteUrls = async (query = "") =>
    (
      (await app().get(`/v1/content/homepage${query}`).expect(200)).body.data as {
        heroImages: { url: string; width: number }[];
      }
    ).heroImages;

  it("shows a banner's Bangla version in Bangla mode and the default one elsewhere", async () => {
    await addBanner();
    const { heroImages } = await addBanner(fakePng(1100, 400));
    const [first, second] = heroImages;
    expect(first!.bn).toBeNull();

    const res = await setBangla(first!.id).expect(200);
    const withBangla = (res.body.data as AdminHomepage).heroImages[0]!;
    expect(withBangla.url).toBe(first!.url);
    expect(withBangla.bn).toMatchObject({ width: 1000 });

    const bangla = await siteUrls("?lang=bn");
    expect(bangla.map((i) => i.url)).toEqual([withBangla.bn!.url, second!.url]);
    expect(bangla[0]!.width).toBe(1000);
    expect(bangla[0]).not.toHaveProperty("bn");
    expect((await siteUrls()).map((i) => i.url)).toEqual([first!.url, second!.url]);
  });

  it("replaces and removes the Bangla version with its file, keeping it through reorders", async () => {
    await addBanner();
    const { heroImages } = await addBanner(fakePng(1100, 400));
    const [first, second] = heroImages;
    const one = (await setBangla(first!.id).expect(200)).body.data as AdminHomepage;
    const oldUrl = one.heroImages[0]!.bn!.url;

    const two = (await setBangla(first!.id, fakePng(900, 300)).expect(200)).body
      .data as AdminHomepage;
    const newUrl = two.heroImages[0]!.bn!.url;
    expect(existsSync(fileFor(oldUrl))).toBe(false);
    expect(existsSync(fileFor(newUrl))).toBe(true);

    const reordered = await app()
      .patch("/v1/admin/homepage")
      .set("Cookie", cookie)
      .send({ imageIds: [second!.id, first!.id] })
      .expect(200);
    expect((reordered.body.data as AdminHomepage).heroImages[1]!.bn!.url).toBe(newUrl);

    const cleared = await app()
      .delete(`/v1/admin/homepage/images/${first!.id}/bn`)
      .set("Cookie", cookie)
      .expect(200);
    expect((cleared.body.data as AdminHomepage).heroImages[1]!.bn).toBeNull();
    expect(existsSync(fileFor(newUrl))).toBe(false);
    expect(existsSync(fileFor(first!.url))).toBe(true);
  });

  it("deletes both files when a banner with a Bangla version is removed", async () => {
    const { heroImages } = await addBanner();
    const banner = heroImages[0]!;
    const bnUrl = ((await setBangla(banner.id).expect(200)).body.data as AdminHomepage)
      .heroImages[0]!.bn!.url;

    await app().delete(`/v1/admin/homepage/images/${banner.id}`).set("Cookie", cookie).expect(200);
    expect(existsSync(fileFor(banner.url))).toBe(false);
    expect(existsSync(fileFor(bnUrl))).toBe(false);
  });

  it("rejects a wrongly shaped Bangla image, unknown banners and non-admins", async () => {
    const { heroImages } = await addBanner();
    await setBangla(heroImages[0]!.id, fakePng(600, 1200)).expect(400);
    await setBangla("64b000000000000000000000").expect(404);

    await createAdmin({ email: "support@example.com", role: "support" });
    const support = await adminCookie("support@example.com");
    await app()
      .put(`/v1/admin/homepage/images/${heroImages[0]!.id}/bn`)
      .set("Cookie", support)
      .attach("file", fakePng(1000, 400), { filename: "x.png", contentType: "image/png" })
      .expect(403);
  });
});
