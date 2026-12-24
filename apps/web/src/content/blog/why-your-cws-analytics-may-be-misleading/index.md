Publishing any project and seeing it grow to be used by thousands of people is always an amazing experience. I've now had two extensions grow to serve thousands of weekly users, and historically I've always tracked the growth of my extensions through the chrome developer dashboard.

The weekly user count shown in the header image is calculated by Chromium's Omaha protocol, which amongst other functions, counts the users that use the extension, where it calculates the number of unique active or update-checking devices by using a method called 'client-regulated counting'. 

All update check requests are examined over a specified time period (7 days in this case) and all but the first request from each client are discarded, giving the count of unique clients.

This protocol also has some mechanisms to prevent over counting, as described more extensively [here](https://chromium.googlesource.com/chromium/src/+/main/docs/updater/protocol_3_1.md#User-Counting).

While the protocol in theory appears well-thought-out, I've increasingly encountered issues with its implementation, potentially due to a significant percentage of my user base using Chromium forks instead of Google Chrome. 

![Weekly User Graph](./1700851656747.png)

 My stated weekly user count has varied from 10,000 -> 13000 -> 8000 -> 13000 -> 4500, with random spikes going up to 60,000 for a single day, which clearly indicate erroneous readings. Google analytics tells me I have ~13000 active users so I'm sticking with that number.

I have still not got a complete answer as to why these analytics are so varied, however I have checked with other developers and even the chrome web support themselves, and the only answer I have gotten so far was that there was "spam on the URL that is used to track updates". 

## How should I track my weekly user count instead?

Google Analytics is my first choice, due to it's nice user interface and no cost, however it's not as simple as just adding a tracking script to your popup or content script (the script which gets injected into the webpage).

Ever since [manifest v3](https://developer.chrome.com/docs/extensions/develop/migrate) banned the use of remote code, even for Google Analytics, the only way to do analytics is via their [measurement API](https://developers.google.com/analytics/devguides/collection/protocol/ga4), which they themselves state is only designed to augment, not replace, their conventional gTag system unfortunately, and lacks some of the features such as geolocation info.

[This is the official recommended way Google tell extension developers to use GA.](https://developer.chrome.com/docs/extensions/mv3/tut_analytics/)

 With the measurement api however, you can track your active weekly user count by giving each user a unique ID, storing it on the extension, then requesting to the measurement api endpoint with the unique ID and the event that happened, such as whenever the user loaded up the website that the extension is for, then the active user count can be checked by looking at all the weekly users that made that request to GA.

Using the measurement API is a little annoying due to the lack of features and the extra setup, however the real-time statistics and api for monitoring the live stats has appeared to be more reliable and consistent.

You can also monitor installs as shown [here](https://github.com/PlasmoHQ/examples/blob/main/with-google-analytics-measurement/background.ts) and uninstalls by setting up a request to the measurement api on a hosted webpage that you set as your uninstall url.

##  How can the faulty analytics affect the extension

Your weekly user count that Google calculates is the one that's publicly displayed on your extension, so aside from giving the extension more credibility, that count directly affects SEO.

LighterFuel used to be the first extension that came up when you searched "Tinder" on the extension store, now it has gone down to the third suggestion, even after getting it's featured badge. 

![LighterFuel users, page views and impressions over the last 6 months](./1700864260824.png)

 As the charts show, LighterFuel has been in a bit of a slump with impressions and page views recently. As a side note, I believe the discrepancy between GA and the CWS page views count is likely to be from people blocking google analytics trackers.

During this period, I have also received emails offering services to artificially boost my chrome web store statistics, manipulating the user count and boosting the SEO on the CWS. 

## Conclusion

In summary, relying solely on Chrome Web Store analytics to monitor your extension's performance may not yield accurate or consistent data, especially if a significant part of your user-base is using Chromium forks. This variation in user count can directly impact your extension's visibility on the Chrome Web Store, potentially affecting SEO, credibility, and ultimately, user trust and growth. 

Therefore, incorporating additional tools like Google Analytics, despite requiring a bit more setup, can help provide accurate user count data, which could lead to more stability and credibility for your extension. 

With the measurements API, you can capture real-time information which seems more robust and consistent. Exploring other analytics systems beyond Google's offering is also advised to ensure that you have a holistic understanding of your user base and the performance of your extension.

Improving your analytics strategy thus, can lead to more visibility, better decision-making, and ultimately, growth for your extension.



GA = Google Analytics

CWS = Chrome Web Store

SEO = Search Engine Optimisation
