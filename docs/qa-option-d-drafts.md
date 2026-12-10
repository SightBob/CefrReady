# ร่าง `option_d` สำหรับ focus-meaning B1 ที่ยังเป็น "—" (25 ข้อ)

> **สถานะ (ตรวจ 10 ธ.ค. 2026): เขียน DB แล้วทั้งหมด** เมื่อ 2 พ.ย. 2026 (ดู `docs/qa-fix-plan.md` ข้อ 14–15) — ตอนนี้ไม่มี focus-meaning ที่ `option_d` เป็น "—" หรือ NULL เหลือ ไฟล์นี้เก็บไว้เป็นหลักฐานร่างเดิมเท่านั้น
> (ข้อความด้านล่างเป็นของตอนร่าง: "ยังมี `option_d = '—'`" ไม่ใช่สถานะปัจจุบัน)
> หลักการ: ตัวเลือกที่ 4 ต้อง **ผิดแต่ฟังดูเป็นไปได้** (อ้างส่วนอื่นของบทสนทนาแบบตีความผิด) และต้องไม่ซ้ำกับ A/B/C เดิม
> ห้ามใช้ draft นี้เขียน DB ก่อนได้รับอนุมัติทีละชุด

| id | โจทย์ | เฉลย | A / B / C (เดิม) | **D ที่เสนอ** | เหตุผลที่ลวงได้ |
|---|---|---|---|---|---|
| 1678 | What does the woman mean? | A | A The senator already sounds like a president. · B The senator needs more experience to be president. · C The senator has been giving more speeches recently. | **The senator is too young to run for president.** | หยิบคำว่า "really young" ในบทสนทนามาเป็นประเด็น แต่ผู้พูดเน้นเรื่องน้ำเสียง/วิธีพูด ไม่ได้พูดถึงคุณสมบัติ |
| 1680 | What does the man mean? | C | A Where did you move home to? · B Where did you go for your holiday? · C Where did you spend your childhood? | **Where are you planning to live in the future?** | "brought up" ถูกตีความเป็นเรื่องที่อยู่将来的 แทนอดีต |
| 1681 | What does the wife mean? | C | A She needs to cancel her trip to visit her brother. · B Her brother agreed to pay for the family vacation. · C Her brother might stay home during the vacation. | **Her brother is not interested in spending time with the family.** | เรื่องเงินถูกตีความเป็นเรื่องความสนใจ/ความสัมพันธ์ |
| 1683 | What does the mother mean? | C | A You should put them away. · B I've told you where to find them. · C You ought to know where they are. | **I don't know where your jeans are.** | ประโยคตอบอ้อม "They're where you put them" ถูกอ่านว่าแม่ไม่รู้ |
| 1684 | What does the woman mean? | C | A She is finished with her work. · B She works every day of the week. · C She works on Saturday and Sunday. | **She does not work at all.** | ตอบ "No" ต่อคำถามเรื่องวันจันทร์ ถ้าอ่านแค่คำแรกจะเหมือนไม่ทำงาน |
| 1685 | What does the woman mean? | A | A She works until 2 p.m. · B She begins work at 2 p.m. · C She finishes work at 10 a.m. | **She works ten hours a day.** | ตัวเลข 10 กับ 2 ถูกนำมาบวกกันผิด (จริงคือ 4 ชั่วโมง) |
| 1686 | What does the man mean? | C | A I don't have it. · B I am looking for it. · C I can give it to you. | **I need it for a moment first.** | "Sure. No problem." ถูกอ่านว่าเขาจะใช้ก่อนแล้วค่อยให้ |
| 1691 | What does the man mean? | B | A He doesn't know the artist. · B He doesn't like the painting. · C He doesn't understand the question. | **He has never seen the painting.** | "I'm not so sure" ถูกอ่านว่าไม่เคยเห็น/ไม่รู้จักงาน |
| 1692 | What does the woman mean? | C | A She tried different foods at the hotel. · B She did not eat at the hotel. · C She did not like the hotel. | **She would go back to the same hotel.** | ประโยคเปรียบเทียบ "อาหารดีกว่าที่พัก" ถ้าอ่านผิดจะเหมือนชมโรงแรม |
| 1693 | What does the man mean? | C | A He is inviting the woman to the museum. · B He wants to know if she liked the museum. · C He thinks the woman should go to the museum. | **He is planning a trip to New York with her.** | "If you go to New York" ถูกอ่านเป็นแผนเดินทางด้วยกัน |
| 1694 | What does the woman mean? | B | A I don't think Jack is annoying. · B I think you are right about Jack. · C I've changed my mind about Jack. | **She thinks Jack should stop complaining.** | "couldn't agree more" ถูกอ่านผิดว่าเป็นคำแนะนำให้แจ็คเปลี่ยนพฤติกรรม |
| 1696 | What does the man mean? | A | A His mother isn't sick anymore. · B He doesn't see his mother often. · C His mother still doesn't feel very well. | **His mother is still in hospital.** | "feeling much better" ถูกอ่านว่าแค่ดีขึ้นแต่ยังนอนโรงพยาบาล |
| 1697 | What does the man mean? | C | A He can't do the dishes later. · B He wants the woman to wash the dishes. · C The woman doesn't need to wash the dishes. | **He forgot to wash the dishes too.** | "It's okay" ถูกอ่านว่ารับคำขอโทษทั้งที่ยังไม่ได้ล้างจาน |
| 1698 | What does the man mean? | C | A He prefers staying at home this time. · B He always goes to the same place for vacation. · C He wants to travel to a place with cool weather. | **He is staying home this summer.** | "away from here" ถูกอ่านกลับด้านว่าไม่ไปไหน |
| 1699 | What does the father mean? | B | A He wants to go with his son. · B He will talk to his son later. · C He needs his son's phone. | **He wants to drive his son to the bus stop.** | บริบท "รถเมล์มาแล้ว" ทำให้คิดว่าพ่อจะไปส่ง |
| 1700 | What does the man mean? | A | A The restaurant is close to school. · B People will have dinner on the beach. · C The class will meet at the main building. | **The dinner will be held in the classroom.** | "main school building" ถูกอ่านเป็นตัวอาคารเรียนแทนที่จะเป็นจุดอ้างอิงที่ตั้งร้าน |
| 1704 | What does the woman mean by her FIRST statement? | C | A She wants to help the man fix his computer. · B She believes the man needs to buy a new computer. · C She thinks the man needs to use the computer more. | **She is surprised that he writes so few letters.** | "Are you still writing letters by hand?" ถูกอ่านว่าเป็นเรื่องปริมาณการเขียนจดหมาย |
| 1705 | What does the man mean by his FIRST comment? | A | A He regularly saw his cousins during the holidays. · B He often traveled to his cousin's house for holidays. · C He wishes he could see his cousins during holidays. | **He no longer sees his cousins.** | เวลาผ่านไปในประโยค ("When I was growing up") ถูกอ่านว่าเลิกติดต่อกันแล้ว |
| 1706 | What does the woman mean? | B | A The professor gave useful homework. · B The professor was helpful to his students. · C The professor presented interesting lecture topics. | **The professor cancels many classes.** | "extra sessions" ทำให้คิดถึงการจัดตารางเรียนผิดปกติ |
| 1714 | What does the man mean? | C | A I can't see the clock from here. · B I don't understand you. · C I don't know the time. | **He is not allowed to wear a watch.** | "I don't have a watch" ถูกอ่านว่าเป็นข้อห้าม/กฎ |
| 1716 | What does the woman mean? | A | A She wants to know where the man was during the meeting. · B She is explaining why she couldn't attend the meeting. · C She is asking what the meeting was about. | **She is angry that the meeting was cancelled.** | "We missed you" ถูกอ่านว่าเป็นการตำหนิเรื่องการประชุม |
| 1718 | What does the man mean? | A | A He wishes he had seen the interview. · B He decided not to watch the interview. · C He plans to watch the news more often. | **He is going to appear on the news again.** | "my interview on News Tonight" ถูกอ่านเป็นแผนออกรายการครั้งต่อไป |
| 1719 | What does the man mean? | A | A He paid someone to plant the bushes. · B He planted the bushes very quickly. · C He is a professional gardener. | **He bought the bushes from a garden centre.** | "I had it done professionally" ถูกโฟกัสที่แหล่งที่มาของต้นไม้แทนคนทำงาน |
| 1721 | What does the man mean? | A | A The woman shouldn't bother taking the class. · B She would take the class if it weren't so difficult. · C There are already too many students in the class. | **He has already taken the class himself.** | "it's supposed to be impossible" ถูกอ่านว่าเขารู้จากประสบการณ์ตัวเอง |
| 1722 | What does the man mean? | A | A His sister might stay home during the vacation. · B He needs to cancel his trip to visit his sister. · C His sister agreed to pay for the family vacation. | **His sister has already booked her ticket.** | "I'm not sure she'll be able to" ถูกอ่านกลับด้านว่าจองแล้ว |

## ก่อนเขียน DB ต้องยืนยัน
1. ทั้ง 25 ข้อเป็น `focus-meaning` / B1 / `active = true` (ตรงกันแล้วจาก DB)
2. `option_d` ใหม่ต้องไม่ซ้ำกับ A/B/C ของข้อนั้น และไม่ทำให้เฉลยเดิม (`correct_answer`) เปลี่ยน
3. เขียนผ่าน `PUT /api/admin/questions/[id]` หรือ SQL ที่มี `rowCount = 1` ต่อแถว + backup ก่อนเขียน (เหมือนรอบ 1679/2153)
4. หลังเขียน: `option_d = '—'` ต้องเหลือ 0 แถว และต้องตรวจว่าหน้าการ์ด focus-meaning แสดง 4 ตัวเลือก
