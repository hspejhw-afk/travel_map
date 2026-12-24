# 여행 사진 지도

한국 195개 시군구 지도에 여행 사진을 채우는 웹앱입니다. 빌드 없이 그대로 열립니다.
로그인, 기기 간 동기화, 공동 지도, 사진 저장은 [Supabase](https://supabase.com)로 처리합니다.
`config.js`를 채우기 전에는 체험 모드로 열리고, 페이지를 닫으면 사진이 사라집니다.

## 처음 설정하기

1. **Supabase 프로젝트 만들기**: https://supabase.com/dashboard 에서 가입하고 New project를 누릅니다. 지역은 Seoul을 고릅니다.
2. **표와 권한 만들기**: SQL Editor를 열어 `setup.sql` 내용을 모두 붙여 넣고 Run을 누릅니다.
3. **이메일 확인 끄기**: Authentication → Sign In / Providers → Email에서 Confirm email을 끄고 저장합니다. 기본 메일 발송은 프로젝트 팀원에게만, 한 시간에 2통까지만 되기 때문에 켜 두면 초대받은 사람이 가입하지 못합니다.
4. **주소와 키 넣기**: 프로젝트 화면 위쪽 Connect에서 Project URL과 Publishable key를 복사해 `config.js`에 넣습니다. `sb_secret_`로 시작하는 키는 절대 넣지 마세요.
5. **깃허브에 올리기**: 이 폴더의 파일을 모두 저장소에 올립니다. 무료 계정에서는 저장소가 Public이어야 합니다.
6. **웹페이지로 열기**: 저장소의 Settings → Pages에서 Deploy from a branch, `main`, `/ (root)`를 고르고 저장합니다. 최대 10분 뒤 `https://아이디.github.io/저장소이름/`에서 열립니다.

## 알아 둘 점

- 코드와 페이지 주소는 공개되지만, 사진과 지도는 로그인한 그 지도의 구성원만 볼 수 있습니다. Publishable key는 공개되어도 되는 키이고, 실제 보호는 `setup.sql`의 접근 규칙이 합니다.
- 공동 지도는 만든 뒤 ‘초대 링크 복사’로 초대합니다. 링크를 가진 사람은 누구나 들어올 수 있으니 함께할 사람에게만 보내고, 새어 나갔으면 ‘초대 링크 바꾸기’를 누르세요.
- 함께 쓸 사람이 모두 가입했으면 Authentication → Sign In / Providers에서 Allow new users to sign up을 끄세요. 모르는 사람이 가입해 저장 공간을 쓰는 일을 막습니다.
- 무료 요금제는 사진 저장 1GB, 전송량 5GB이고, 일주일쯤 쓰지 않으면 프로젝트가 멈춥니다. Supabase 화면에서 다시 켜면 데이터는 그대로 있습니다.
- 비밀번호를 잊은 사람이 있으면 SQL Editor에서 아래처럼 새로 정해 줄 수 있습니다.

```sql
update auth.users set encrypted_password = extensions.crypt('새비밀번호', extensions.gen_salt('bf')) where email = '이메일';
```

## 파일

- `index.html`, `app.css`, `app.js`: 화면과 동작
- `server.js`, `config.js`: Supabase 연결과 설정
- `setup.sql`: Supabase에서 한 번 실행하는 설정
- `regions.json`: 시군구 경계. 부산·대구·광주·대전·울산은 광역시 하나로 합침
- `manifest.json`, `icon.png`: 휴대폰 바탕화면에 추가할 때 쓰는 이름과 아이콘
- `supabase.js`: [supabase-js](https://github.com/supabase/supabase-js) 2.121.0 (MIT, `LICENSE-supabase.txt`)
- `exifr.js`: 사진의 촬영 위치와 날짜 읽기 ([exifr](https://github.com/MikeKovarik/exifr), MIT)

## 경계 데이터 출처

본 데이터는 통계청 통계지리정보서비스(SGIS, https://sgis.kostat.go.kr)에서 공공누리 제1유형으로 개방한 행정동 경계를 가공한 것이며(가공: vuski/admdongkor, https://github.com/vuski/admdongkor), CC BY 4.0으로 배포됩니다. 이 저장소에서는 일반구를 시로, 부산·대구·광주·대전·울산의 구·군을 광역시로 합치고 해안선을 단순하게 줄였으며, 울릉도와 독도의 위치와 크기를 바꿔 그렸습니다.
