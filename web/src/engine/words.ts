/**
 * What a manager types in another language, put into the English words that reader.ts knows.
 * This is a word list, not a translator: it lets the built-in reader follow amounts, products and
 * common requests without a language model. When a model is connected, it gets the original words.
 */
import { language } from "./i18n.ts";
import { PHRASES } from "./phrases.ts";

// Word beginnings by meaning. "x*" in Latin script means any ending; other scripts always allow endings.
const THINGS: [english: string, stems: string][] = [
  ["sunscreen", "सनस्क्रीन সানস্ক্রিন సన్‌స్క్రీన్ సన్స్క్రీన్ சன்ஸ்கிரீன் સનસ્ક્રીન ಸನ್‌ಸ್ಕ್ರೀನ್ ಸನ್ಸ್ಕ್ರೀನ್ സൺസ്ക്രീൻ ਸਨਸਕ੍ਰੀਨ ସନସ୍କ୍ରିନ୍ سن_اسکرین protector_solar protetor_solar crema_solar crème_solaire sonnencreme sonnenschutz* واقي_شمس واقي_الشمس tabir_surya 日焼け止め 防晒"],
  ["protein bars", "प्रोटीन প্রোটিন ప్రోటీన్ புரோட்டீன் પ્રોટીન ಪ್ರೋಟೀನ್ പ്രോട്ടീൻ ਪ੍ਰੋਟੀਨ ପ୍ରୋଟିନ୍ پروٹین barritas_de_proteína proteína* proteína protéin* protein* بروتين プロテイン 蛋白"],
  ["budget earbuds", "ईयरबड इअरबड हेडफोन हेडफ़ोन ইয়ারবাড হেডফোন ఇయర్‌బడ్స్ ఇయర్బడ్ హెడ్‌ఫోన్ இயர்பட் ஹெட்ஃபோன் ઇયરબડ હેડફોન ಇಯರ್‌ಬಡ್ ಇಯರ್ಬಡ್ ಹೆಡ್‌ಫೋನ್ ഇയർബഡ് ഹെഡ്ഫോൺ ਈਅਰਬਡ ਹੈੱਡਫੋਨ ଇୟରବଡ୍ ایئربڈ ہیڈ_فون auriculares écouteurs casque_audio ohrhörer* kopfhörer* fones fone سماعات earbud* イヤホン ヘッドホン 耳机"],
  ["skincare cream", "स्किनकेयर क्रीम त्वचेची ত্বকের ক্রিম చర్మ క్రీమ్ சரும கிரீம் ત્વચા ક્રીમ ಚರ್ಮ ಕ್ರೀಮ್ ചർമ്മ ക്രീം ਚਮੜੀ ਕਰੀਮ ତ୍ୱଚା کریم جلد cuidado_de_la_piel crema crème soins_de_la_peau hautpflege* creme cuidados_com_a_pele بشرة كريم perawatan_kulit krim スキンケア 化粧水 护肤 面霜"],
  ["makeup", "मेकअप लिपस्टिक মেকআপ লিপস্টিক మేకప్ లిప్‌స్టిక్ ஒப்பனை மேக்கப் லிப்ஸ்டிக் મેકઅપ લિપસ્ટિક ಮೇಕಪ್ ಲಿಪ್‌ಸ್ಟಿಕ್ മേക്കപ്പ് ലിപ്സ്റ്റിക് ਮੇਕਅੱਪ ਲਿਪਸਟਿਕ ମେକଅପ୍ میک_اپ لپ_اسٹک maquillaje maquillage lippenstift* schminke maquiagem batom مكياج riasan lipstik メイク 口紅 彩妆 口红"],
  ["shampoo", "शैम्पू शॅम्पू শ্যাম্পু షాంపూ ஷாம்பு શેમ્પૂ ಶಾಂಪೂ ഷാംപൂ ਸ਼ੈਂਪੂ ସାମ୍ପୁ شیمپو champú shampo* شامبو シャンプー 洗发"],
  ["clothes", "कपड़े कपड़ों कपडे পোশাক জামা దుస్తులు బట్టలు ஆடை கપડ કપડાં ಬಟ್ಟೆ വസ്ത്ര ਕੱਪੜੇ ପୋଷାକ کپڑے ropa vêtement* kleidung mode roupa* ملابس pakaian baju 洋服 服 衣服 服装"],
  ["shoes", "जूते जूता शूज জুতা బూట్లు షూస్ காலணி ஷூ જૂતા બૂટ ಶೂ ಚಪ್ಪಲಿ ഷൂ ਜੁੱਤੀ ਜੁੱਤੇ ଜୋତା جوتے zapat* zapatillas chaussures baskets schuhe sneaker sapato* tênis أحذية حذاء sepatu 靴 スニーカー 鞋"],
  ["smartphone", "स्मार्टफोन स्मार्टफ़ोन मोबाइल मोबाईल স্মার্টফোন মোবাইল స్మార్ట్‌ఫోన్ మొబైల్ ஸ்மார்ட்ஃபோன் மொபைல் સ્માર્ટફોન મોબાઇલ ಸ್ಮಾರ್ಟ್‌ಫೋನ್ ಮೊಬೈಲ್ സ്മാർട്ട്ഫോൺ മൊബൈൽ ਸਮਾਰਟਫੋਨ ਮੋਬਾਈਲ ସ୍ମାର୍ଟଫୋନ୍ ମୋବାଇଲ اسمارٹ_فون موبائل móvil* teléfono* téléphone* smartphone* handy celular* هاتف هواتف ponsel スマホ スマートフォン 手机"],
  ["laptop", "लैपटॉप लॅपटॉप ল্যাপটপ ల్యాప్‌టాప్ லேப்டாப் લેપટોપ ಲ್ಯಾಪ್‌ಟಾಪ್ ലാപ്ടോപ്പ് ਲੈਪਟਾਪ ଲାପଟପ لیپ_ٹاپ portátil* ordinateur* laptop* notebook* حاسوب ノートパソコン パソコン 笔记本 电脑"],
  ["coffee", "कॉफी कॉफ़ी কফি కాఫీ காபி કોફી ಕಾಫಿ കാപ്പി ਕੌਫੀ କଫି کافی_برانڈ café kaffee قهوة kopi コーヒー 咖啡"],
  ["chips snack", "स्नैक नमकीन स्नॅक চিপস স্ন্যাক స్నాక్ சிற்றுண்டி ஸ்நாக் નાસ્ત ತಿಂಡಿ ലഘുഭക്ഷണ ਸਨੈਕ ਨਮਕੀਨ ସ୍ନାକ୍ اسنیک نمکین snack* aperitivo* camilan وجبات_خفيفة お菓子 スナック 零食"],
  ["chocolate", "चॉकलेट চকলেট చాక్లెట్ சாக்லேட் ચોકલેટ ಚಾಕೊಲೇಟ್ ചോക്ലേറ്റ് ਚਾਕਲੇਟ ଚକୋଲେଟ چاکلیٹ chocolat* schokolade* شوكولاتة cokelat チョコ 巧克力"],
  ["exam course", "कोर्स परीक्षा কোর্স পরীক্ষা కోర్సు పరీక్ష தேர்வு பாடநெறி કોર્સ પરીક્ષા ಕೋರ್ಸ್ ಪರೀಕ್ಷೆ കോഴ്സ് പരീക്ഷ ਕੋਰਸ ਇਮਤਿਹਾਨ କୋର୍ସ ପରୀକ୍ଷା کورس امتحان curso* examen* cours kurs* prüfung* دورة kursus ujian 講座 試験 课程 考试"],
  ["travel", "यात्रा पर्यटन प्रवास होटल ভ্রমণ হোটেল ప్రయాణ హోటల్ பயண હોટેલ પ્રવાસ ಪ್ರವಾಸ ಹೋಟೆಲ್ യാത്ര ਯਾਤਰਾ ਹੋਟਲ ଭ୍ରମଣ سفر ہوٹل viaje* hotel* voyage* reise* viage* سياحة perjalanan wisata 旅行 ホテル 酒店"],
  ["car", "कार_ गाड़ी গাড়ি కారు கார்_ கார்க ગાડી કાર_ ಕಾರು കാർ ਕਾਰ_ ਗੱਡੀ କାର୍ گاڑی coche* voiture* auto autos carro* سيارة mobil 車 汽车"],
  ["bike scooter", "बाइक स्कूटर বাইক স্কুটার బైక్ స్కూటర్ பைக் ஸ்கூட்டர் બાઇક સ્કૂટર ಬೈಕ್ ಸ್ಕೂಟರ್ ബൈക്ക് സ്കൂട്ടർ ਬਾਈਕ ਸਕੂਟਰ ବାଇକ୍ بائیک اسکوٹر moto* motorrad* vélo* fahrrad* دراجة motor バイク 自転車 摩托 自行车"],
  ["toys", "खिलौने खेळणी খেলনা బొమ్మ பொம்மை રમકડ ಆಟಿಕೆ കളിപ്പാട്ട ਖਿਡੌਣ ଖେଳଣା کھلون juguete* jouet* spielzeug* brinquedo* ألعاب_أطفال mainan おもちゃ 玩具"],
  ["baby", "शिशु बेबी बाळ শিশু శిశు குழந்தை બેબી ಮಗು ശിശു ਬੇਬੀ ଶିଶୁ بے_بی bebé* bébé* baby* bebê* رضيع bayi 赤ちゃん ベビー 婴儿"],
  ["pet food", "पालतू পোষা పెంపుడు செல்லப்பிராணி પાળતુ ಸಾಕುಪ್ರಾಣಿ വളർത്തുമൃഗ ਪਾਲਤੂ ପୋଷା پالتو mascota* animaux haustier* animais_de_estimação حيوانات_أليفة hewan_peliharaan ペット 宠物"],
  ["furniture", "फर्नीचर फ़र्नीचर আসবাব ఫర్నిచర్ மரச்சாமான் ફર્નિચર ಪೀಠೋಪಕರಣ ഫർണിച്ചർ ਫਰਨੀਚਰ ଆସବାବ فرنیچر mueble* meubles möbel* móveis أثاث mebel furnitur 家具"],
  ["investment bank", "निवेश गुंतवणूक বিনিয়োগ ব্যাঙ্ক పెట్టుబడి முதலீட்டு રોકાણ ಹೂಡಿಕೆ നിക്ഷേപ ਨਿਵੇਸ਼ ନିବେଶ سرمایہ_کاری inversión investissement* geldanlage* investimento* استثمار investasi 投資 投资"],
  ["video game", "वीडियो_गेम मोबाइल_गेम গেম వీడియో_గేమ్ கேம் ગેમ ಗೇಮ್ ഗെയിം ਗੇਮ ଗେମ୍ گیم videojuego* jeu_vidéo jeux_vidéo videospiel* jogo_de لعبة_فيديو gim ゲーム 游戏"],
  ["cricket", "क्रिकेट ক্রিকেট క్రికెట్ கிரிக்கெட் ક્રિકેટ ಕ್ರಿಕೆಟ್ ക്രിക്കറ്റ് ਕ੍ਰਿਕਟ କ୍ରିକେଟ کرکٹ críquet cricket كريكيت クリケット 板球"],
  ["books", "किताब पुस्तक বই పుస్తక புத்தக પુસ્તક ಪುಸ್ತಕ പുസ്തക ਕਿਤਾਬ ବହି کتاب libro* livre* bücher buch livro* كتب buku 本を 書籍 书籍 图书"],
  ["gym", "जिम জিম జిమ్ ஜிம் જિમ ಜಿಮ್ ജിമ്മ ਜਿਮ ଜିମ୍ جم gimnasio salle_de_sport fitnessstudio academia النادي gym ジム 健身"],
  ["college students", "छात्र विद्यार्थ कॉलेज ছাত্র শিক্ষার্থী কলেজ విద్యార్థ కాలేజీ மாணவ கல்லூரி વિદ્યાર્થી કૉલેજ કોલેજ ವಿದ್ಯಾರ್ಥಿ ಕಾಲೇಜ വിദ്യാർത്ഥി കോളേജ ਵਿਦਿਆਰਥੀ ਕਾਲਜ ଛାତ୍ର କଲେଜ طلبہ طلباء کالج universitari* estudiante* étudiant* studierende studenten universitári* estudante* طلاب الجامعات mahasiswa 大学生 学生"],
  ["mothers", "माताओं माँओं मातांसाठी মায়েদের తల్లులు தாய்மார் માતાઓ ತಾಯಂದಿರ അമ്മമാർ ਮਾਵਾਂ ମାଆମାନ ماؤں madres mamás mères mamans mütter mães أمهات ibu-ibu ママ 妈妈"],
];
const FLAGS: [string, string][] = [
  ["gambling", "जुए जुआ जुगार জুয়া జూద சூதாட்ட જુગાર ಜೂಜ ചൂതാട്ട ਜੂਏ ਜੂਆ ଜୁଆ جوئے جوا apuestas jeux_d'argent glücksspiel* apostas قمار القمار judi ギャンブル 赌博"],
  ["alcohol", "शराब दारू মদ মದ್ಯ మద్యం மது_ દારૂ ಮದ್ಯ മദ്യ ਸ਼ਰਾਬ ମଦ شراب alcohol alcool alkohol* álcool كحول الكحول alkohol 酒 アルコール"],
  ["politics", "राजनीति राजकारण রাজনীতি రాజకీయ அரசியல் રાજકારણ ರಾಜಕೀಯ രാഷ്ട്രീയ ਸਿਆਸਤ ਰਾਜਨੀਤੀ ରାଜନୀତି سیاست política politique politik سياسة السياسة 政治"],
];
const NOT = "नहीं मत नको नाही নয় চাই_না వద్దు வேண்டாம் નહીં નહિ ಬೇಡ വേണ്ട ਨਹੀਂ ନୁହେଁ نہیں nada_de sin evitar pas_de sans évite* keine keinen ohne nada sem evite* دون بدون لا_أريد jangan tanpa 不可 なし 避け 不要 避开";
const ASKS: [string, string][] = [
  ["undo", "वापस_लो वापस_लें मागे_घ्या ফিরিয়ে_নিন వెనక్కి_తీసుకో திரும்பப்_பெறு પાછું_લો ಹಿಂಪಡೆ തിരിച്ചെടുക്ക ਵਾਪਸ_ਲਓ ଫେରାଇ_ନିଅ واپس_لیں deshacer deshaz annule* rückgängig desfazer desfaça تراجع batalkan 元に戻 撤销"],
  ["why", "क्यों का_नाही का_निवड কেন ఎందుకు ஏன் કેમ ಯಾಕೆ ಏಕೆ എന്തുകൊണ്ട് ਕਿਉਂ କାହିଁକି کیوں por_qué pourquoi warum wieso por_que لماذا kenapa mengapa なぜ どうして 为什么 为何"],
  ["compare", "तुलना তুলনা పోల్చ ஒப்பிடு સરખાવ સરખામણી ಹೋಲಿಸ താരതമ്യ ਤੁਲਨਾ ତୁଳନା موازنہ compara* compare* vergleich* قارن bandingkan 比べ 比較 比较"],
  ["how sure", "कितने_पक्के कितना_यकीन किती_खात्री কতটা_নিশ্চিত ఎంత_నమ్మకం எவ்வளவு_உறுதி કેટલી_ખાતરી ಎಷ್ಟು_ಖಾತ್ರಿ എത്ര_ഉറപ്പ ਕਿੰਨਾ_ਯਕੀਨ କେତେ_ନିଶ୍ଚିତ کتنا_یقین qué_tan_seguro cuán_seguro à_quel_point wie_sicher quanta_certeza مدى_تأكدك seberapa_yakin どれくらい確か 多大把握"],
  ["approve", "मंज़ूर मंजूर অনুমোদন ఆమోదించ ఆమోదం ஒப்புதல் મંજૂર ಅನುಮೋದಿಸ അംഗീകരിക്ക ਮਨਜ਼ੂਰ ମଞ୍ଜୁର منظور aprobar aprueba approuve* freigeben genehmig* aprovar aprove أوافق موافق setujui 承認 批准"],
  ["remove", "हटा निकाल काढ সরা বাদ_দ তেస তీసేయ తొలగించ నீக்கு நீக்க કાઢ હટાવ ತೆಗೆ നീക്ക ਹਟਾ ਕੱਢ ହଟା ବାଦ୍ ہٹا نکال quita* elimina* retire* enlève* entfern* rausnehm* nimm remov* tire أزل احذف keluarkan hapus 外し 外す 削除 移除 去掉"],
  ["add", "जोड़ शामिल जोडा সমাবেশ যোগ_কর చేర్చ சேர்க்க ઉમેર ಸೇರಿಸ ചേർക്ക ਜੋੜ ਸ਼ਾਮਲ ଯୋଡ଼ شامل añade* agrega* incluye* ajoute* hinzufüg* nimm_auf adicion* inclua أضف tambahkan masukkan 追加 加入 添加"],
  ["play it safe", "सुरक्षित नाकामी अपयश নিরাপদ ব্যর্থ సురక్షిత విఫల பாதுகாப்ப தோல்வி સલામત નિષ્ફળ ಸುರಕ್ಷಿತ ವಿಫಲ സുരക്ഷിത പരാജയ ਸੁਰੱਖਿਅਤ ਨਾਕਾਮੀ ସୁରକ୍ଷିତ ବିଫଳ محفوظ_کھیل ناکامی cautela prudente fracaso prudent* échec sicher flop vorsichtig com_cautela fracasso الفشل بحذر aman gagal hati-hati 安全 慎重 失敗 稳妥 失败 谨慎"],
  ["bold big swing", "साहसी जोखिम_लो धाडसी সাহসী ధైర్య துணிச்ச துணிவ સાહસ ಧೈರ್ಯ ധൈര്യ ਦਲੇਰ ସାହସ جرأت audaz arriesga* audacieu* mutig ousad* جريء berani 大胆"],
  ["smaller creators", "छोटे_क्रिएटर छोटे_क्रिएटरों ছোট_ক্রিয়েটর చిన్న_క్రియేటర్ சிறிய_கிரியேட்டர் નાના_ક્રિએટર ಚಿಕ್ಕ_ಕ್ರಿಯೇಟರ್ ചെറിയ_ക്രിയേറ്റ ਛੋਟੇ_ਕ੍ਰਿਏਟਰ ଛୋଟ_କ୍ରିଏଟର چھوٹے_کری creadores_pequeños petits_créateurs kleinere_creator kleine_creator criadores_menores criadores_pequenos محتوى_أصغر kreator_kecil 小さめのクリエイター 小さいクリエイター 较小的创作者 小创作者"],
  ["bigger creators", "बड़े_क्रिएटर मोठे_क्रिएटर মশহুর বড়_ক্রিয়েটর పెద్ద_క్రియేటర్ பெரிய_கிரியேட்டர் મોટા_ક્રિએટર ದೊಡ್ಡ_ಕ್ರಿಯೇಟರ್ വലിയ_ക്രിയേറ്റ ਵੱਡੇ_ਕ੍ਰਿਏਟਰ ବଡ଼_କ୍ରିଏଟର بڑے_کری creadores_grandes grands_créateurs größere_creator criadores_maiores محتوى_أكبر kreator_besar 大きめのクリエイター 较大的创作者 大创作者"],
  ["likes", "लाइक प्रतिक्रिया लोकांनी_त्यांबद्दल_बोल बात_करें লাইক সাড়া নিয়ে_কথা లైక్ స్పందన గురించి_మాట్లాడ லைக் பற்றிப்_பேச લાઇક પ્રતિભાવ એની_વાત ಲೈಕ್ ಪ್ರತಿಕ್ರಿಯ ಬಗ್ಗೆ_ಮಾತಾಡ ലൈക്ക പ്രതികരണ ਲਾਈਕ ਹੁੰਗਾਰ ਦੀ_ਗੱਲ ଲାଇକ୍ ପ୍ରତିକ୍ରିୟା لائک ردعمل_دیں کی_بات_کریں me_gusta se_hable interacción j'aime qu'on_en_parle likes reaktionen darüber_reden curtidas que_falem إعجاب تفاعل يتحدث_الناس suka membicarakan いいね 話題に 反応 点赞 互动 讨论"],
  ["views", "व्यू व्ह्यू ভিউ వ్యూస్ பார்வைகள் વ્યૂ ವೀಕ್ಷಣೆ വ്യൂസ് ਵਿਊ ଭ୍ୟୁ ویوز visualizaciones vues aufrufe visualizações مشاهد tayangan 再生 观看"],
  ["india", "भारत ভারত భారత్ இந்திய ભારત ಭಾರತ ഇന്ത്യ ਭਾਰਤ ଭାରତ بھارت india inde indien índia الهند インド 印度"],
  ["half the budget", "आधा_बजट बजट_आधा निम्मे_बजेट বাজেট_অর্ধেক অর্ধেক_বাজেট సగం_బడ్జెట్ బడ్జెట్_సగం பாதி_பட்ஜெட் અડધું_બજેટ બજેટ_અડધું ಅರ್ಧ_ಬಜೆಟ್ പകുതി_ബജറ്റ് ਅੱਧਾ_ਬਜਟ ਬਜਟ_ਅੱਧਾ آدھا_بجٹ بجٹ_آدھا mitad_del_presupuesto moitié_du_budget halbe_budget halbiere* metade_do_orçamento نصف_الميزانية setengah_anggaran 予算を半分 预算减半"],
  ["trend", "trend_scout"], ["intel", "influencer_intel"], ["audit", "campaign_auditor"],
  ["turn off", "बंद_कर बंद_करा বন্ধ_কর ఆపండి ఆఫ్_చేయ நிறுத்து બંધ_કર ಆಫ್_ಮಾಡಿ ഓഫ്_ചെയ്യ ਬੰਦ_ਕਰ ବନ୍ଦ_କର بند_کر desactiva* apaga* désactive* ausschalten schalte desligu* أوقف matikan nonaktifkan オフ 关掉 关闭"],
];
const UNITS: [number, string][] = [
  [1e5, "लाख লাখ লক্ষ లక్ష லட்ச લાખ ಲಕ್ಷ ലക്ഷ ਲੱਖ ଲକ୍ଷ لاکھ لكح lakh* lacs lac l"], [1e7, "करोड़ कोटी কোটি కోట్ల కోటి கோடி કરોડ ಕೋಟಿ കോടി ਕਰੋੜ କୋଟି کروڑ كرور crore* cr"],
  [1e3, "हज़ार हजार হাজার వేలు వేల ஆயிர હજાર ಸಾವಿರ ആയിര ਹਜ਼ਾਰ ହଜାର ہزار mil mille tausend ألف ribu k 千"], [1e6, "millon* millón million* milhõ* milhão mio مليون juta 百万"], [1e4, "万"], [1e8, "億 亿"],
];
const ZEROS = "०০౦௦૦೦൦੦୦۰٠０";

const LATIN = new Set(["es", "fr", "de", "pt", "id"]);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** one pattern per list of stems: whole words in Latin script, word beginnings elsewhere */
const pattern = (stems: string) => stems.split(" ").map((w) => {
  const end = w.endsWith("_") ? "(?![\\p{L}\\p{M}])" : "";
  const s = esc(w.replace(/[*_]$/, "")).replace(/_/g, "\\s+");
  return /^[a-zà-ÿ]/i.test(w) ? `(?<![\\p{L}])${s}${w.endsWith("*") ? "\\p{L}*" : "(?![\\p{L}])"}` : `${s}${end}`;
}).join("|");
const compile = (list: [string, string][]) => list.map(([e, s]) => [e, new RegExp(pattern(s), "iu")] as const);
let ready: { things: ReturnType<typeof compile>; flags: ReturnType<typeof compile>; asks: ReturnType<typeof compile>; not: RegExp; units: [number, RegExp][]; wanted: RegExp } | null = null;
const book = () => (ready ??= { things: compile(THINGS), flags: compile(FLAGS), asks: compile(ASKS), wanted: new RegExp(`¤(\\d+)[\\p{L}\\p{M}]*\\s*(?:de\\s+|回|次)?(?:(${pattern(ASKS.find(([e]) => e === "views")![1])})|(?:${pattern(ASKS.find(([e]) => e === "likes")![1])}))`, "giu"), not: new RegExp(pattern(NOT), "iu"),
  units: UNITS.map(([n, s]) => [n, new RegExp(`(\\d[\\d.,]*)\\s*(?:${pattern(s).replaceAll("(?<![\\p{L}])", "")})`, "giu")]) });

export function inEnglish(raw: string): string {
  const foreign = /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(raw);
  if (!foreign && !LATIN.has(language())) return raw;
  // someone using a Spanish screen may still type English
  if (!foreign && (raw.match(/\b(?:the|we|our|have|with|and|for|what|drop|them|is|not|i|want)\b/gi)?.length ?? 0) >= 2) return raw;
  const { things, flags, asks, not, units, wanted } = book();
  let s = raw.normalize("NFC").replace(/[\u0966-\u0D6F\u0660-\u06F9\uFF10-\uFF19]/g, (d) => {
    for (const z of ZEROS) { const k = d.charCodeAt(0) - z.charCodeAt(0); if (k >= 0 && k <= 9) return String(k); }
    return d;
  });
  for (const [n, re] of units) s = s.replace(re, (_, d: string) => {
    const x = parseFloat(/^\d+,\d{1,2}$/.test(d) ? d.replace(",", ".") : d.replace(/,/g, ""));
    return ` ¤${Math.round(x * n)}`;
  });
  // "50 lakh views" is a result they want; every other amount is money
  s = s.replace(/₹\s*¤/g, "₹").replace(wanted, (_, n: string, views?: string) => ` ${n} ${views ? "views" : "likes"} `).replace(/¤(\d+)/g, "₹$1 ");
  const told: string[] = [];
  let product = false;
  for (const part of s.split(/[;!?।۔،、。！？；\n]+|[.,，](?!\d)/)) {
    if (!part.trim()) continue;
    const found = (l: ReturnType<typeof compile>) => l.filter(([, re]) => re.test(part)).map(([e]) => e);
    const [what, bad, ask] = [found(things), found(flags), found(asks)], no = not.test(part);
    const facts = part.match(/\d+ (?:views|likes)\b|₹\s*[\d.,]+|\bC\s?-?\d{3,5}\b|\d+\s*%/gi) ?? [];
    const out: string[] = [];
    if (ask.includes("why")) out.push(no || /ない|不选|不選|\bno\b|\bnicht\b|\bpas\b|\bnão\b|\bbukan\b|ليس|નહ|இல்லை|కాదు|ಇಲ್ಲ|ಯಾಕಿಲ್ಲ|ഇല്ല|ନୁହେଁ|ਨਹੀਂ/iu.test(part) ? "why not" : "why");
    out.push(...ask.filter((a) => a !== "why"));
    if (bad.length || (no && what.length)) out.push(`${no ? "avoid" : "about"} ${[...bad, ...(no ? what : [])].join(" and ")}`);
    if (!no && what.length) {
      // only products with a translated name are named back to the manager
      const named = product ? undefined : what.find((w) => PHRASES.includes(w));
      if (named) product = true;
      out.push(`${named ? `launching a ${named}, ` : ""}${what.join(", ")}`);
    }
    told.push([...out, ...facts].join(" "));
  }
  // words typed in English letters inside another script are kept as they are
  const english = foreign ? raw.match(/[a-z][a-z'-]{2,}/gi)?.join(" ") ?? "" : "";
  return [...told, english].filter(Boolean).join(". ") || raw;
}
