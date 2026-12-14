export const browser = import.meta.env.MODE === "browser";
export const desktop = import.meta.env.MODE === "desktop";
export const standalone = browser || desktop;
export const tagline = "A private, open source app for Venice AI";
export const site = "https://vesta.theblockchaingods.com";
export const author = "https://github.com/TheBlockchainGods";
export const repo = author + "/vesta";
