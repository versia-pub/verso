/**
 * The people of the server Under the Stairs: who the viewer is dressed as, and who they know.
 * @module
 */
import type { Profile } from "./profile.ts";

/** What the viewer's profile says. */
export const nour: Omit<Profile, "username"> = {
    displayName: "Nour Haddad",
    photos: { avatar: { name: "face-nour", from: [235, 120, 90], to: [110, 40, 90] } },
    about: {
        note: "I run this server. mostly posting about computers and my cat",
        pronouns: { en: "she/her" },
    },
};

/** Those who live on the viewer's instance. */
export const localPeople = {
    teo: {
        username: "teo",
        displayName: "Teo Marsh",
        photos: { avatar: { name: "face-teo", from: [70, 130, 190], to: [20, 40, 80] } },
        about: { note: "Mostly trains, sometimes maps" },
    },
    alexandra: {
        username: "alexandra",
        displayName: "Alexandra Bartholomew-Featherstonehaugh de la Montagne III",
        photos: { avatar: { name: "face-alexandra", from: [220, 180, 90], to: [130, 70, 40] } },
    },
    priya: { username: "priya", displayName: "Priya Nair" },
} as const satisfies Record<string, Profile>;

/** Those who live on the second instance. */
export const remotePeople = {
    mika: {
        username: "mika",
        displayName: "Mika Sørby 🌊",
        photos: {
            avatar: { name: "face-mika", from: [80, 190, 190], to: [30, 70, 110] },
            header: { name: "banner-dunes", from: [220, 200, 160], to: [90, 110, 130] },
            background: { name: "backdrop-ridge", from: [150, 170, 200], to: [40, 60, 90] },
        },
        about: {
            note: [
                "Hi, I’m Mika!",
                "I take pictures along the west coast of Norway, mostly on medium format film. " +
                "I work in a library so I post in the evenings.",
                "Mondays: scans from my last roll\nThursdays: contact sheets, unedited\n" +
                "#winterlight is a project I’m doing this winter",
                "Please ask before you repost my pictures somewhere else, it’s usually fine!",
            ].join("\n\n"),
            pronouns: { en: "they/them" },
            location: "Bergen",
            birthday: "--05-03",
            timezone: "Europe/Oslo",
            fields_attributes: [
                { name: "Website", value: "https://mika.example" },
                { name: "Prints", value: "https://prints.mika.example" },
                { name: "Camera", value: "Medium format, 80 mm" },
                { name: "Languages", value: "no, en, a little 日本語" },
                { name: "Zines", value: "Brygge (2024), Regn (2025)" },
                { name: "Chat", value: "@mika:foto.example" },
                { name: "Commissions", value: "Closed until March 🌱" },
            ],
        },
    },
    cleo: {
        username: "cleo",
        displayName: "Cleo Varga",
        photos: {
            avatar: { name: "face-cleo", from: [140, 190, 90], to: [40, 90, 60] },
            header: { name: "banner-dahlia", from: [220, 90, 120], to: [90, 30, 70] },
            background: { name: "backdrop-fern", from: [90, 140, 90], to: [20, 50, 40] },
        },
        about: {
            note: [
                "I have an allotment and a blog about it.",
                "Seeds to swap\nBorage, 2025: 40 left\nRed orache, 2026: 12 left",
            ].join("\n\n"),
            location: "A greenhouse",
            fields_attributes: [
                { name: "Zone", value: "8b" },
                { name: "Swaps", value: "DM me" },
                { name: "Blog", value: "https://garden.example" },
            ],
        },
    },
    juno: {
        username: "juno",
        displayName: "Juno Falk",
        about: { note: "new here, hi" },
    },
    best_deals: { username: "best_deals_4417", displayName: "Best Deals" },
} as const satisfies Record<string, Profile>;

/** One of the people, by the name seeds use. */
export type PersonName = keyof typeof localPeople | keyof typeof remotePeople;
