export const browser = import.meta.env.MODE === "browser";
export const desktop = import.meta.env.MODE === "desktop";
export const standalone = browser || desktop;
export const site = "https://venice.theblockchaingods.com";
export const author = "https://github.com/TheBlockchainGods";
export const repo = author + "/venice-chat";
