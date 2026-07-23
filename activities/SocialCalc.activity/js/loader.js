requirejs.config({
    baseUrl: "lib",
    paths: {
        activity: "../js",
        meshkit: "meshkit"
    }
});

requirejs(["activity/activity"]);
