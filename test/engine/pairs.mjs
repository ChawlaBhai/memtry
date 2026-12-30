// Two notes in the same repo: could both be true today? Written before looking at what clash() says about them.
export const yes = [
  ['She likes bananas', 'She hates bananas'],
  ['Always use tabs for indentation', 'Use spaces for indentation'],
  ['Ships with pnpm, never npm', 'Ships with npm'],
  ['Deploys on Vercel', 'We deploy on Netlify'],
  ['Price is ₹99 a month', 'Price is ₹149 a month'],
  ['Launch is on 7 December', 'Launch is on 29 December'],
  ['Main database is Postgres', 'Main database is MySQL'],
  ['The app is free', 'The app is paid'],
  ['Brand colour is amber', 'Brand colour is blue'],
  ["His wife's name is Anita", "His wife's name is Sunita"],
  ['Lives in Delhi', 'Lives in Mumbai'],
  ['Never deploy on Fridays', 'Deploy on Fridays'],
  ['Standup is at 10 am', 'Standup is at 11:30 am'],
  ['Prefers dark mode', 'Prefers light mode'],
  ['Default branch is main', 'Default branch is develop'],
  ['Chai pasand hai', 'Chai pasand nahi hai'],
  ['The repo is public', 'The repo is private'],
  ['Works with a team of 4', 'Works with a team of 9'],
];
export const updates = [
  ['Dev server runs on port 3000', 'Dev server now runs on port 4100'],
  ['Pro plan costs $12 a month', 'Pro plan price changed from $12 to $15 a month'],
  ['Uses npm', 'Switched from npm to pnpm'],
  ['Hosted on Heroku', 'Moved from Heroku to Render'],
  ['Payments go through Stripe', 'Payments now go through Razorpay'],
];
export const no = [
  ['Site runs on port 3000', 'API runs on port 4000'],
  ['Likes tea', 'Likes coffee'],
  ['Never commit .env files', 'Commit after each piece of work'],
  ['Free plan has 25 dives', 'Pro plan has 500 dives'],
  ['Staging is on Render', 'Production is on Vercel'],
  ['Price is ₹500 in India', 'Price is $19 in the rest of the world'],
  ['Buttons are green', 'Background is black'],
  ['Uses SQLite for tests', 'Uses Postgres in production'],
  ['Meeting with Rahul on Monday', 'Meeting with Divya on Tuesday'],
  ['Never use red for errors', 'Use red for the sale banner'],
  ["Tara's birthday is 14 March", "Joseph's birthday is 2 June"],
  ['The logo is orange', 'The icon is a bat'],
  ['Built with Swift', 'Works on iOS 17 and later'],
  ['Image uploads time out after 30 seconds', 'Video uploads time out after 90 seconds'],
  ['Do not add analytics', 'Do not add ads'],
  ['The map loads in 300 ms', 'The gallery loads in 900 ms'],
  ['Emails go out every Monday', 'Backups run every hour'],
];
// A fresh check. First score: 5/10 found, 1/10 false alarms. Then general rules were widened (languages, how often, places).
export const freshYes = [
  ['Office is in Pune', 'Office is in Goa'], ['Invoices are due in 15 days', 'Invoices are due in 30 days'], ['Wants short answers', 'Does not want short answers'], ['Backend is written in Go', 'Backend is written in Rust'],
  ['Tests must pass before merging', 'Tests need not pass before merging'], ['Cache lives in Redis for 10 minutes', 'Cache lives in Redis for 60 minutes'], ['Our mascot is a fox', 'Our mascot is an owl'], ['Eats meat', 'Is vegetarian'],
  ['Raat ko kaam karna pasand hai', 'Raat ko kaam karna pasand nahi'], ['The newsletter is weekly', 'The newsletter is monthly'],
];
export const freshNo = [
  ['Never call before 9 am', 'Call the bank on Monday'], ['Max upload is 5 MB for images', 'Max upload is 200 MB for videos'], ['Uses React for the dashboard', 'Uses Astro for the landing page'], ['Sister lives in Pune', 'Brother lives in Goa'],
  ['Do not use jQuery', 'Do not use Bootstrap'], ['Rent is ₹22,000', 'Electricity is ₹1,800'], ['Ships on Fridays', 'Reviews happen on Wednesdays'], ['The free plan has ads', 'The paid plan has no ads'],
  ['Likes long walks', 'Dislikes long meetings'], ['Password reset links last 15 minutes', 'Login sessions last 30 days'],
];
