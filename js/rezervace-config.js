/* ==========================================================================
   Rezervace – konfigurace (jediné místo s adresami webhooků)
   --------------------------------------------------------------------------
   slotsUrl  – Make scénář „Rezervace · volné sloty“ (GET)
   bookUrl   – Make scénář „Rezervace · vytvoření“ (POST)
   suggestKey – API klíč Mapy.com JEN pro našeptávač adres (samostatný klíč omezený na domény webu,
                NE ten z Make). Prázdný = widget funguje bez našeptávání.
   Když jsou slotsUrl i bookUrl prázdné, widget běží v ukázkovém režimu s vymyšlenými sloty
   (hodí se pro ladění vzhledu bez Make).
   ========================================================================== */
window.DUO_REZERVACE = {
  slotsUrl: "https://hook.eu1.make.com/gdk0bwezsiquspzra9blv1qaqpyurqdt",
  bookUrl: "https://hook.eu1.make.com/1way5mnta2dbue3umfb7f1wonsnf37l4",
  suggestKey: "zcmMqxAb2jXrwYh7qtBGudArCVO165j2a40xNtLhVro",        // vložte sem klíč z developer.mapy.com (omezený na duoalarm.cz + localhost)
  regions: ["Královéhradecký kraj", "Liberecký kraj"], // našeptávač ukáže jen adresy v těchto krajích (backend hlídá totéž)
  gdprUrl: "gdpr",
  phone: "+420 775 687 877",
  phoneHref: "+420775687877",
  email: "info@duoalarm.cz",
  pick: 1,               // kolik slotů se vybírá (backend to hlídá taky)
  cacheMinutes: 5        // jak dlouho si prohlížeč pamatuje načtené sloty pro stejnou adresu
};
