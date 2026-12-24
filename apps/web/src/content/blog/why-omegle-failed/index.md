Omegle, a popular online chat platform that celebrated anonymous connections, has come to an abrupt end after 14 years of operation. The platform, which pioneered the concept of random video chats with strangers, has faced its downfall amid a surge of controversies and lawsuits. Users from across the globe who once found solace in the platform's anonymity now accuse it of fostering an environment conducive to abuse and harassment. 

This unexpected closure marks the end of an era. 

My first popular chrome extension was for Omegle, it maintained around 1250 weekly users for the years it was up, and it had over 25000 installs. This was my first venture into transfer learning with image classification algorithms and inspired me to look into the process of transfer learning with my final year project at Royal Holloway, [linked here](https://github.com/Acorn221/RHUL-Final-Year-Project).

[Here's the source code for the extension](https://github.com/Acorn221/Omegle-Anti-Nudity)

![The icon I created for the extension](./1699619762582.png)

Omegle was a WebRTC p2p platform, where their servers only arranged which user would speak to another user, meaning they did not process any video from the users on their servers. 

![https://dzone.com/articles/scaling-webrtc-based-applications](./1699618205087.png)

 Due to the nature of WebRTC p2p functioning solely to allocate users to converse with each other, routing the video from 1 client directly to the other, it allowed user videos to escape scrutiny. This brought into play a series of "anti-nudity" servers, where clients would sporadically - typically every minute - send a video frame to be processed via a detection algorithm. In the event of nudity detection, the user's IP and unique ID, appended through a cookie, would be block-listed temporarily.

The problem with this system was that any user could open their developer tools and block the HTTP request to the anti nudity servers, or even just change the image that was contained in the request, and they would be left alone on Omegle, unchecked and unfiltered. In essence, it was akin to blindly trusting a criminal's "not guilty" plea.

Omegle had no manual report buttons and no convenient way to report anyone abusing the platform.

From a technical standpoint, I propose a more intricate, albeit more secure, system, where Omegle could have required clients to transmit a hash of their video and the incoming video from their paired 'stranger' to the "anti-nudity" servers. Subsequently, a validation check could take place, comparing the received hash with what the user had just transmitted. Any discrepancies could prompt the "strangers" to be redirected from the p2p WebRTC and funnelled via Omegle servers, where content can go through thorough verification. Any explicit content detected at this stage would immediately lead to an offender's ban. 

![A rough diagram of the hashing system for the proposed solution](./1699621641049.jpg)

This method would be more complicated than their existing system however it would also be much more robust, and less susceptible to abuse.

Despite these propositions, these solutions fail to tackle the inherent issues that Omegle faced. The platform needed enhanced checks to restrict access from minors, and the pseudo-anonymous format of the site contradicted any form of reputation system, thereby obstructing the cultivation of a wholesome community.
