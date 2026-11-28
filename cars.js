const RARITY={common:{name:"Сток",color:"#9e9e9e",mult:1},uncommon:{name:"Стрит",color:"#4caf50",mult:1.15},rare:{name:"Спорт",color:"#2196f3",mult:1.35},epic:{name:"Тюнинг",color:"#9c27b0",mult:1.6},legendary:{name:"D1 Pro",color:"#ff9800",mult:1.9},mythic:{name:"Легенда",color:"#f44336",mult:2.3}};

const RAW="Toyota Corolla KE70|JP|sedan|#d7ccc8|110;Nissan Laurel C33|JP|sedan|#b0bec5|130;Toyota Mark II GX81|JP|sedan|#eceff1|135;Nissan Cefiro A31|JP|sedan|#90a4ae|140;Mazda MX-5 NA|JP|coupe|#e53935|150;Toyota Sprinter AE86|JP|hatch|#ffffff|170;Nissan Silvia S12|JP|hatch|#78909c|160;Toyota Cresta GX90|JP|sedan|#cfd8dc|165;Nissan 180SX|JP|hatch|#f4511e|185;Honda Civic EG6|JP|hatch|#fdd835|175;Nissan Skyline R31|JP|coupe|#607d8b|180;Mazda RX-7 FC3S|JP|coupe|#eeeeee|200;Toyota Altezza|JP|sedan|#ffb300|210;Nissan Skyline R32|JP|coupe|#37474f|225;Toyota Mark II JZX90|JP|sedan|#2e7d32|230;Nissan Laurel C35|JP|sedan|#f5f5f5|220;Toyota Soarer|JP|coupe|#263238|235;Nissan Stagea|JP|wagon|#90a4ae|225;Toyota Chaser JZX90|JP|sedan|#e0e0e0|240;Nissan Silvia S13|JP|coupe|#00897b|245;Nissan Silvia S14|JP|coupe|#8e24aa|260;Honda S2000|JP|coupe|#fb8c00|275;Toyota Supra MA70|JP|coupe|#c62828|265;Toyota Chaser JZX100|JP|sedan|#ffffff|290;Toyota Mark II JZX100|JP|sedan|#1b5e20|285;Nissan Skyline ER34|JP|sedan|#0277bd|300;Nissan 350Z|JP|coupe|#ff8f00|310;Nissan 300ZX|JP|coupe|#b71c1c|305;Mazda RX-8|JP|coupe|#1565c0|295;Subaru Impreza GC8|JP|sedan|#0d47a1|315;Mitsubishi Evo VI|JP|sedan|#d32f2f|325;Nissan Silvia S15|JP|coupe|#00acc1|340;Mazda RX-7 FD3S|JP|coupe|#fdd835|360;Toyota Supra JZA80|JP|coupe|#ff6f00|380;Nissan GT-R R32|JP|coupe|#455a64|370;Nissan GT-R R33|JP|coupe|#4a148c|375;Nissan 370Z|JP|coupe|#00838f|365;Toyota GT86|JP|coupe|#d50000|355;Subaru BRZ|JP|coupe|#0288d1|355;Toyota GR86|JP|coupe|#f5f5f5|385;Nissan SilEighty|JP|hatch|#1565c0|365;Honda NSX NA1|JP|super|#ffffff|410;Mitsubishi Evo IX|JP|sedan|#b71c1c|400;Subaru STI GDB|JP|sedan|#1a237e|395;Toyota GR Supra|JP|coupe|#fbc02d|430;Nissan GT-R R34|JP|coupe|#0288d1|460;Toyota GR Yaris|JP|hatch|#e53935|420;Nissan 400Z|JP|coupe|#fdd835|450;Nissan GT-R R35|JP|super|#b0bec5|490;Lexus LFA|JP|super|#f5f5f5|520;BMW 318i E30|DE|sedan|#a1887f|145;BMW 320i E36|DE|sedan|#78909c|170;Mercedes 190E|DE|sedan|#bcaaa4|165;BMW 525i E34|DE|sedan|#455a64|190;Mercedes W124|DE|sedan|#90a4ae|195;BMW 325i E30|DE|coupe|#d32f2f|240;BMW 328i E36|DE|coupe|#1565c0|265;BMW 330i E46|DE|sedan|#546e7a|285;BMW M3 E30|DE|coupe|#e53935|330;BMW M3 E36|DE|coupe|#fdd835|350;BMW M5 E34|DE|sedan|#311b92|360;Mercedes 190E Evo|DE|sedan|#212121|375;BMW M3 E46 CSL|DE|coupe|#78909c|415;BMW M5 E39|DE|sedan|#0d47a1|425;Mercedes C63 W204|DE|coupe|#eceff1|445;BMW M2 F87|DE|coupe|#00838f|455;BMW M3 E92|DE|coupe|#e53935|475;BMW M4 F82|DE|coupe|#1a237e|495;Mercedes AMG GT-R|DE|super|#2e7d32|515;Porsche 911 GT3|DE|super|#76ff03|550";

const SPECS=[{s:"Stock",p:0,w:0},{s:"Street",p:110,w:0},{s:"Touge Spec",p:210,w:1},{s:"Widebody",p:320,w:1},{s:"D1GP Pro",p:440,w:1}];
const CARS_DB=[];let cid=1;
RAW.split(';').forEach((row,i)=>{
  const parts=row.split('|');
  const n=parts.at(0),co=parts.at(1),b=parts.at(2),cl=parts.at(3),bp=+parts.at(4);
  const list=i%2===0?[SPECS.at(0),SPECS.at(2),SPECS.at(4)]:[SPECS.at(1),SPECS.at(3)];
  list.forEach(sp=>{
    const pi=Math.min(999,bp+sp.p);
    const r=pi<230?"common":pi<360?"uncommon":pi<510?"rare":pi<680?"epic":pi<840?"legendary":"mythic";
    const nm=pi/1000;
    CARS_DB.push({id:cid++,name:`${n} ${sp.s}`,country:co,rarity:r,pi,body:b,color:cl,speed:+(4.5+nm*4.8).toFixed(2),grip:+(0.938-nm*0.04).toFixed(3),turn:+(0.05+nm*0.023).toFixed(3),wing:sp.w});
  });
});

const CASES_DB=[
  {id:"rust",name:"Ржавый двор",price:350,desc:"Дешевая классика для первых заносов",color:"#8d6e63",weights:{common:88,uncommon:11.2,rare:.8,epic:0,legendary:0,mythic:0}},
  {id:"street_jdm",name:"Ночной Токио",price:950,desc:"Уличные JDM-купе и седаны 90-х",color:"#4caf50",weights:{common:55,uncommon:38,rare:6.5,epic:.5,legendary:0,mythic:0}},
  {id:"german_club",name:"Немецкий автобан",price:1800,desc:"Только баварцы, Mercedes и Porsche",color:"#1565c0",filterCountry:"DE",weights:{common:48,uncommon:37,rare:12.5,epic:2.1,legendary:.35,mythic:.05}},
  {id:"touge",name:"Горный серпантин",price:2800,desc:"Легкие и маневренные тачки для тоге",color:"#00897b",weights:{common:30,uncommon:48,rare:18.5,epic:3.1,legendary:.35,mythic:.05}},
  {id:"jdm_tuning",name:"Осака Канджо",price:5000,desc:"Заряженные турбо-монстры и обвесы",color:"#9c27b0",weights:{common:10,uncommon:42,rare:38,epic:8.8,legendary:1.1,mythic:.1}},
  {id:"d1gp",name:"Кубок D1GP",price:9500,desc:"Профессиональные дрифт-болиды",color:"#ff9800",weights:{common:0,uncommon:25,rare:52,epic:19,legendary:3.6,mythic:.4}},
  {id:"initial_legend",name:"Призрак Акины",price:18000,desc:"Культовые авто из аниме и кино",color:"#e53935",weights:{common:0,uncommon:10,rare:45,epic:35,legendary:8.8,mythic:1.2}},
  {id:"god_tier",name:"Император Дрифта",price:35000,desc:"Элита мирового дрифта (1000+ сил)",color:"#ffd54f",weights:{common:0,uncommon:0,rare:30,epic:45,legendary:20,mythic:5}}
];
