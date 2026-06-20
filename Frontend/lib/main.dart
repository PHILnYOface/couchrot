import 'dart:convert';
import 'dart:ffi';
import 'package:flutter/cupertino.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:logging/logging.dart'; // Import the logging package
import 'loginscreen.dart';
import 'registerscreen.dart';
import 'item_detail_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

// import 'package:auth0_flutter/auth0_flutter.dart'; // Import Auth0 package

//import 'package:webview_flutter/webview_flutter.dart';

final log = Logger('MyApp'); // Create a logger instance

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SharedPreferences prefs = await SharedPreferences.getInstance();
  String? username = prefs.getString('username');
  String? userId = prefs.getString('userId');
  print('Retrieved UserId: $userId');
  print('Retrieved username: $username'); // Add this line
  runApp(MyApp(username: username));
}

class MyApp extends StatelessWidget {
  final String? username;

  const MyApp({super.key, this.username});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'CouchRot',
      theme: ThemeData(
        primarySwatch: Colors.blue,
      ),
      home: BottomNavDemo(
          username: username), // Pass the username to BottomNavDemo
    );
  }
}

class BottomNavDemo extends StatefulWidget {
  final String? username;
  const BottomNavDemo({super.key, this.username});

  @override
  BottomNavDemoState createState() => BottomNavDemoState();
}

class BottomNavDemoState extends State<BottomNavDemo> {
  String _selectedCategory = 'books';
  String? _username;
  int _selectedIndex = 0;
  List<dynamic> _homeItems = []; // List to store fetched items for home screen
  Map<String, dynamic> _userData = {}; // List to store user data for /rot route
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();

  void _handleItemTap(Map<String, dynamic> item, String category) {
    print(category);
    if (category.toLowerCase() == 'shows') {
      print("check if shows");
      // Handle TV shows differently by fetching additional details
      _fetchTVShowDetails(item);
    } else {
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (context) =>
              ItemDetailScreen(item: item, category: category),
        ),
      );
    }
  }

  void _handleRadioClicked(String value) {
    print("new thing !!!!");
    print(value);
    _selectedCategory = value.toLowerCase();
  }

  void _fetchTVShowDetails(Map<String, dynamic> item) async {
    print("Tv Show");
    final tvShowId = item['id'];
    print(tvShowId);
    final response =
        await http.get(Uri.parse('http://10.0.0.104:8000/tv_show/$tvShowId'));
    if (response.statusCode == 200) {
      final tvShowDetails = jsonDecode(response.body);
      print(tvShowDetails);
      // Navigate to ItemDetailScreen with TV show details
      Navigator.push(
        context,
        MaterialPageRoute(
          builder: (context) =>
              ItemDetailScreen(item: tvShowDetails, category: 'shows'),
        ),
      );
    } else {
      print('Error fetching TV show details: ${response.statusCode}');
    }
  }

  void _onItemTapped(int index) {
    setState(() {
      if (_selectedIndex != index) {
        _selectedIndex = index;
        switch (index) {
          case 0:
            _navigatorKey.currentState?.popUntil(ModalRoute.withName('/'));
            break;
          case 1:
            _navigatorKey.currentState?.pushNamed('/search');
            break;
          case 2:
            _navigatorKey.currentState?.pushNamed('/rot');
            break;
          case 3:
            _navigatorKey.currentState
                ?.pushNamed('/discover'); // Navigate to the Discover page
            break;
        }
      }
    });
  }

  @override
  void initState() {
    super.initState();
    // _selectedCategory = '';
    fetchData();
    _username = widget.username;
  }

  Future<void> fetchData() async {
    try {
      SharedPreferences prefs = await SharedPreferences.getInstance();
      String? username = prefs.getString('username');
      if (username == null) {
        log.warning('No username found in SharedPreferences');
        return;
      }

      final response = await http
          .get(Uri.parse('http://10.0.0.104:8000/user_groups/$username'));

      if (response.statusCode == 200) {
        // If the request is successful, parse the JSON response
        setState(() {
          _homeItems = List<dynamic>.from(jsonDecode(response.body)['groups']);
        });
      } else {
        // Handle errors if any
        log.warning('Failed to load data: ${response.statusCode}');
        log.warning('Error message: ${response.body}');
      }
    } catch (e, stackTrace) {
      log.severe('An error occurred while fetching data', e, stackTrace);
    }
  }

  // Future<void> fetchDataForRot() async {
  //   try {
  //     final response = await http
  //         .get(Uri.parse('http://10.0.0.104:8000/userlibrary/$_username'));

  //     if (response.statusCode == 200) {
  //       setState(() {
  //         _userData = jsonDecode(response.body);
  //       });
  //     } else {
  //       log.warning('Failed to load data for Rot page: ${response.statusCode}');
  //     }
  //   } catch (e, stackTrace) {
  //     log.severe(
  //         'An error occurred while fetching data for Rot page', e, stackTrace);
  //   }
  // }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.amber,
      appBar: AppBar(
        title: Text("$_username"), // Display username in title
      ),
      drawer: Drawer(
        child: ListView(
          padding: EdgeInsets.zero,
          children: <Widget>[
            const DrawerHeader(
              decoration: BoxDecoration(
                color: Colors.blue,
              ),
              child: Text(
                'Menu',
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 24,
                ),
              ),
            ),
            ListTile(
              title: const Text('Login'),
              onTap: () async {
                // Navigate to the registration screen
                final result = await Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (context) => const LoginScreen()));
                if (result == true) {
                  SharedPreferences prefs =
                      await SharedPreferences.getInstance();
                  String? newUsername = prefs.getString('username');
                  setState(() {
                    _username = newUsername;
                  });
                }
              },
            ),
            ListTile(
              title: const Text('Register'),
              onTap: () async {
                // Navigate to the registration screen
                final result = await Navigator.push(
                    context,
                    MaterialPageRoute(
                        builder: (context) => const RegisterScreen()));
                if (result == true) {
                  SharedPreferences prefs =
                      await SharedPreferences.getInstance();
                  String? newUsername = prefs.getString('username');
                  setState(() {
                    _username = newUsername;
                  });
                }
              },
            ),
            // Add more list items as needed
          ],
        ),
      ),

      body: Navigator(
        key: _navigatorKey,
        initialRoute: '/',
        onGenerateRoute: (RouteSettings settings) {
          WidgetBuilder? builder;
          // Define Routes for different Screens
          switch (settings.name) {
            case '/':
              builder = (BuildContext context) => HomeScreen(key: UniqueKey());
              break;
            case '/search':
              builder = (BuildContext context) => SearchScreen(
                    onItemTap: (item) =>
                        _handleItemTap(item, _selectedCategory),
                    onRadioClicked: (value) => _handleRadioClicked(value),
                    selectedCategory: _selectedCategory,
                  );
              break;
            case '/rot':
              // fetchDataForRot();
              builder = (BuildContext context) => const RotContent();
              break;
            case '/discover': // Define the Discover screen widget
              builder = (BuildContext context) => const DiscoverScreen();
              break;
            // Add more routes as needed
          }
          builder ??= (BuildContext context) => Container(); // Default builder
          return MaterialPageRoute(builder: builder, settings: settings);
        },
      ),

      // body: Center(
      //   child: _items.isNotEmpty ? HomeContent(items: _items) : const CircularProgressIndicator(),
      // ),
      bottomNavigationBar: BottomNavigationBar(
        items: const <BottomNavigationBarItem>[
          BottomNavigationBarItem(
            icon: Icon(Icons.home),
            label: 'Home',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.search),
            label: 'Search',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.local_movies),
            label: 'Rot',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.explore),
            label: 'Discover',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.menu),
            label: 'Menu',
          ),
        ],
        currentIndex: _selectedIndex,
        selectedItemColor: Colors.red,
        onTap: _onItemTapped,
        showSelectedLabels: true,
        showUnselectedLabels: true,
        unselectedFontSize: 14,
        selectedFontSize: 14,
        iconSize: 24,
        selectedIconTheme: const IconThemeData(size: 28),
        type: BottomNavigationBarType.fixed,
      ),
    );
  }
}

// Define the custom widget for the home screen
class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  _HomeScreenState createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  List<dynamic> groups = [];
  bool isLoading = true;

  @override
  void initState() {
    super.initState();
    fetchGroups();
  }

  Future<void> fetchGroups() async {
    SharedPreferences prefs = await SharedPreferences.getInstance();
    String? username = prefs.getString('username');
    print("start fetching groups for username: $username");
    if (username == null) {
      print('Username is null');
      isLoading = false; // Update loading state
      return;
    }

    final response = await http.get(Uri.parse('http://10.0.0.104:8000/user_groups/$username'));
    if (response.statusCode == 200) {
      var data = jsonDecode(response.body);
      setState(() {
        groups = data['groups'];
        isLoading = false; // Update loading state
      });
    } else {
      print('Failed to load groups, status code: ${response.statusCode}');
      print('Response body: ${response.body}');
      isLoading = false; // Update loading state
    }
  }


// Future<void> fetchGroupMedia(String groupId) async {
//   try {
//     final response = await http.get(Uri.parse('http://your-backend-url/group-media/$groupId'));
//     if (response.statusCode == 200) {
//       var data = jsonDecode(response.body);
//       if (data != null && data['books'] is List) {
//         setState(() {
//           groupMedia = data; // Storing the whole media object
//         });
//       } else {
//         print('Books data is not available or not in expected format');
//       }
//     } else {
//       print('Failed to fetch group media, status code: ${response.statusCode}');
//     }
//   } catch (e) {
//     print('An error occurred while fetching group media: $e');
//   }
// }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Home'),
      ),
      body: isLoading
        ? const Center(child: CircularProgressIndicator())
        : groups.isEmpty
        ? const Center(child: Text("No groups available"))
        : ListView.builder(
            itemCount: groups.length,
            itemBuilder: (context, index) {
              return GroupWidget(group: groups[index]);
            },
          ),
    );
  }
}

class GroupWidget extends StatelessWidget {
  final Map<String, dynamic> group;

  GroupWidget({required this.group});

  @override
  Widget build(BuildContext context) {
    print(group);
    // Collect all media into a single list with category and recommendation info
    List<Widget> allMediaCards = [];
    ['books', 'movies', 'shows', 'games'].forEach((category) {
      List<dynamic> mediaList = group[category] as List<dynamic>? ?? [];
      mediaList.forEach((mediaItem) {
        allMediaCards.add(MediaCard(media: mediaItem, category: category));
      });
    });

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.all(8.0),
          child: Text(group['group_name'] ?? 'Unnamed Group', style: Theme.of(context).textTheme.headline6),
        ),
        SizedBox(
          height: 250, // Adjust height as needed
          child: ListView(
            scrollDirection: Axis.horizontal,
            children: allMediaCards,
          ),
        ),
      ],
    );
  }
}

//   Widget _buildMediaSection(
//       BuildContext context, String title, List<dynamic> mediaList) {
//     if (mediaList.isEmpty) {
//       return Padding(
//         padding: const EdgeInsets.all(8.0),
//         child: Text("$title: No items available",
//             style: Theme.of(context).textTheme.subtitle1),
//       );
//     }
//     return Column(
//       crossAxisAlignment: CrossAxisAlignment.start,
//       children: [
//         Padding(
//           padding: const EdgeInsets.all(8.0),
//           child: Text(title, style: Theme.of(context).textTheme.subtitle1),
//         ),
//         SizedBox(
//           height: 200,
//           child: ListView.builder(
//             scrollDirection: Axis.horizontal,
//             itemCount: mediaList.length,
//             itemBuilder: (context, index) {
//               var media = mediaList[index];
//               return MediaCard(media: media);
//             },
//           ),
//         ),
//       ],
//     );
//   }
// }


class MediaCard extends StatelessWidget {
  final Map<String, dynamic> media;
  final String category; // This is new to hold the category

  MediaCard({required this.media, required this.category});

  @override
  Widget build(BuildContext context) {
    String title = media['title'] ?? media['name'] ?? "No title";
    String imageUrl = media['imageUrl'] ?? media['poster_path'] ?? 'https://via.placeholder.com/150';
    String recommendedBy = media['recommended_by'] ?? "Unknown";

    return Container(
      width: 150,
      height: 500,
      margin: const EdgeInsets.all(8.0),
      decoration: BoxDecoration(
        color: Colors.white,
        boxShadow: [
          BoxShadow(
            color: Colors.grey.withOpacity(0.5),
            spreadRadius: 2,
            blurRadius: 5,
            offset: const Offset(0, 3),
          ),
        ],
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.all(8.0),
            child: Text(category.toUpperCase(),
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.bold,
                  color: Colors.blue,
                )),
          ),
          Image.network(
            imageUrl,
            height: 100,
            width: double.infinity,
            fit: BoxFit.cover,
          ),
          Padding(
            padding: const EdgeInsets.all(8.0),
            child: Text(title, style: TextStyle(fontWeight: FontWeight.bold)),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8.0),
            child: Text("User: $recommendedBy",
                style: TextStyle(fontSize: 12, fontStyle: FontStyle.italic)),
          ),
        ],
      ),
    );
  }
}

// Widget to create each section title and placeholder
class CategorySection extends StatelessWidget {
  final String title;
  final List<dynamic> items;
  final String username;

  const CategorySection(
      {Key? key,
      required this.title,
      required this.items,
      required this.username})
      : super(key: key);

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10.0),
        child: Text('No $title available.',
            style: Theme.of(context).textTheme.subtitle1),
      );
    }

    return Padding(
      padding: const EdgeInsets.all(8.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(title, style: Theme.of(context).textTheme.headline6),
          const SizedBox(height: 10),
          ListView.builder(
            physics: const NeverScrollableScrollPhysics(),
            shrinkWrap: true,
            itemCount: items.length,
            itemBuilder: (context, index) {
              var item = items[index];
              return ListTile(
                leading: item['imageUrl'] != null
                    ? Image.network(item['imageUrl'], width: 50, height: 50)
                    : const Icon(Icons.image_not_supported),
                title: Text(item['title'] ?? 'Untitled'),
                onTap: () => showRecommendationDialog(context, item,
                    username), // Add the recommendation dialog here
              );
            },
          ),
        ],
      ),
    );
  }
}

Future<void> showRecommendationDialog(BuildContext context,
    Map<String, dynamic> mediaItem, String username) async {
  final response =
      await http.get(Uri.parse('http://10.0.0.104:8000/user_groups/$username'));
  if (response.statusCode == 200) {
    final groups = jsonDecode(response.body)['groups'];
    showDialog(
      context: context,
      builder: (BuildContext context) {
        print(mediaItem['title']);
        return AlertDialog(
          title: Text('Recommend "${mediaItem['title']}" to a group'),
          content: SingleChildScrollView(
            child: ListBody(
              children: groups.map<Widget>((group) {
                print(group);
                return ListTile(
                  title: Text(group['group_name']),
                  onTap: () => recommendMediaToGroup(
                      context, group['id'], mediaItem, username),
                );
              }).toList(),
            ),
          ),
          actions: <Widget>[
            TextButton(
              child: const Text('Cancel'),
              onPressed: () => Navigator.of(context).pop(),
            ),
          ],
        );
      },
    );
  } else {
    ScaffoldMessenger.of(context)
        .showSnackBar(const SnackBar(content: Text('Failed to fetch groups.')));
  }
}

void recommendMediaToGroup(BuildContext context, String groupId,
    Map<String, dynamic> mediaItem, String username) async {
      print("Recommendationmediatogroup");
  mediaItem['recommended_by'] = username;
  print(username);
  print(groupId);
  print(mediaItem['category']);
  print(mediaItem);

  final response = await http.post(
    Uri.parse('http://10.0.0.104:8000/recommend_media_to_group'),
    headers: <String, String>{
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: jsonEncode({
      'username': username,
      'group_id': groupId,
      'media_category': mediaItem['category'], // e.g., 'books', 'movies'
      'media_data': mediaItem, // Sending the entire media item
    }),
  );

  if (response.statusCode == 200) {
    ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Media recommended successfully!')));
  } else {
    ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Failed to recommend media: ${response.body}')));
  }
}

// Define the SearchScreen widget
class SearchScreen extends StatefulWidget {
  final Function(Map<String, dynamic>) onItemTap;
  final Function(String) onRadioClicked;

  String selectedCategory;

  SearchScreen(
      {super.key,
      required this.onItemTap,
      required this.onRadioClicked,
      required this.selectedCategory});

  @override
  _SearchScreenState createState() => _SearchScreenState();
}

class RotContent extends StatefulWidget {
  const RotContent({Key? key}) : super(key: key);

  @override
  _RotContentState createState() => _RotContentState();
}

class _RotContentState extends State<RotContent> {
  Map<String, dynamic> userData = {};
  bool isLoading = true;

  @override
  void initState() {
    super.initState();
    _fetchUserData();
  }

  Future<void> _fetchUserData() async {
    SharedPreferences prefs = await SharedPreferences.getInstance();
    String? username = prefs.getString('username');
    if (username != null) {
      final response = await http
          .get(Uri.parse('http://10.0.0.104:8000/userlibrary/$username'));
      if (response.statusCode == 200) {
        setState(() {
          userData = jsonDecode(response.body);
          isLoading = false;
        });
      } else {
        // Handle errors or show an error message
        print('Failed to load user data');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('My Library'),
      ),
      body: isLoading
          ? const Center(child: CircularProgressIndicator())
          : SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  if (userData.isNotEmpty) ...[
                    if (userData['media'] != null &&
                        userData['media']['books'] != null)
                      CategorySection(
                        title: 'Books',
                        items: userData['media']['books'],
                        username: userData['username'],
                      ),
                    if (userData['media'] != null &&
                        userData['media']['movies'] != null)
                      CategorySection(
                        title: 'Movies',
                        items: userData['media']['movies'],
                        username: userData['username'],
                      ),
                    if (userData['media'] != null &&
                        userData['media']['shows'] != null)
                      CategorySection(
                        title: 'Shows',
                        items: userData['media']['shows'],
                        username: userData['username'],
                      ),
                    if (userData['media'] != null &&
                        userData['media']['games'] != null)
                      CategorySection(
                        title: 'Games',
                        items: userData['media']['games'],
                        username: userData['username'],
                      ),
                  ],
                  const SizedBox(height: 20),
                ],
              ),
            ),
    );
  }
}

class _SearchScreenState extends State<SearchScreen> {
  // String _selectedCategory = "super";
  late TextEditingController _controller;
  List<dynamic> _searchResults = []; //Default category

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
        appBar: AppBar(
          title: const Text('Search'),
          automaticallyImplyLeading: false, // Remove back button
        ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                Radio<String>(
                  value: 'Books',
                  groupValue: widget.selectedCategory,
                  onChanged: (value) {
                    widget.onRadioClicked(value!);
                    setState(() {
                      widget.selectedCategory = value;
                      _searchResults = [];
                      print(widget.selectedCategory);
                    });
                  },
                  // onChanged: (value) {
                  //   widget.onRadioClicked;
                  // },
                ),
                const Text('Books'),
                Radio<String>(
                  value: 'Movies',
                  groupValue: widget.selectedCategory,
                  onChanged: (value) {
                    widget.onRadioClicked(value!);
                    setState(() {
                      widget.selectedCategory = value;
                      _searchResults = [];
                      print(widget.selectedCategory);
                    });
                  },
                ),
                const Text('Movies'),
                Radio<String>(
                  value: 'Shows',
                  groupValue: widget.selectedCategory,
                  onChanged: (value) {
                    widget.onRadioClicked(value!);
                    setState(() {
                      widget.selectedCategory = value;
                      _searchResults = [];
                      print(widget.selectedCategory);
                    });
                  },
                ),
                const Text('Shows'),
                Radio<String>(
                  value: 'Games',
                  groupValue: widget.selectedCategory,
                  onChanged: (value) {
                    widget.onRadioClicked(value!);
                    setState(() {
                      widget.selectedCategory = value;
                      _searchResults = [];
                    });
                  },
                ),
                const Text('Games'),
                // Radio<String>(
                //   value: 'Games',
                //   groupValue: _selectedCategory,
                //   onChanged: (value) {
                //     setState(() {
                //       _selectedCategory = value!;
                //     });
                //   },
                // ),
                // const Text('VG'),
              ],
            ),
            Padding(
              padding: const EdgeInsets.all(8.0),
              child: TextField(
                controller: _controller,
                decoration: InputDecoration(
                  hintText: 'Enter Search Query',
                  suffixIcon: IconButton(
                    icon: const Icon(Icons.search),
                    onPressed: () {
                      _search();
                    },
                  ),
                ),
              ),
            ),
            Expanded(
                child: ListView.builder(
              itemCount: _searchResults.length,
              itemBuilder: (context, index) {
                final result = _searchResults[index];
                if (widget.selectedCategory == 'Books') {
                  return _buildBookResult(result);
                } else if (widget.selectedCategory == 'Movies') {
                  return _buildMovieResult(result);
                } else if (widget.selectedCategory == 'Shows') {
                  return _buildTvShowResult(result);
                } else if (widget.selectedCategory == 'Games') {
                  return _buildVideoGameResult(result);
                }
                return null;
              },
            )),
          ],
        ));
  }

  Widget _buildBookResult(Map<String, dynamic> result) {
    return GestureDetector(
      onTap: () {
        widget.onItemTap(result);
      },
      child: Padding(
        padding: const EdgeInsets.all(8.0),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(
            children: [
              Expanded(
                flex: 1,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Image.network(
                    result['thumbnail'] ?? '',
                    height: 150,
                  ),
                ),
              ),
              Expanded(
                flex: 2,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        result['title'] ?? '',
                        style: const TextStyle(
                            fontSize: 16, fontWeight: FontWeight.bold),
                        textAlign: TextAlign.left,
                      ),
                      const SizedBox(
                        height: 4,
                      ),
                      Text(
                        result['authors']?.join(', ') ?? 'Unknown Author',
                        style: const TextStyle(fontSize: 14),
                        textAlign: TextAlign.left,
                      ),
                    ],
                  ),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildMovieResult(Map<String, dynamic> result) {
    return GestureDetector(
      onTap: () {
        widget.onItemTap(result);
      },
      child: Padding(
        padding: const EdgeInsets.all(8.0),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(
            children: [
              Expanded(
                flex: 1,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Image.network(
                    result['poster_path'] ?? '',
                    height: 150,
                  ),
                ),
              ),
              Expanded(
                flex: 2,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        result['title'] ?? '',
                        style: const TextStyle(
                            fontSize: 16, fontWeight: FontWeight.bold),
                        textAlign: TextAlign.left,
                      ),
                      const SizedBox(
                        height: 4,
                      ),
                      Text(
                        result['release_date'] ?? 'Unknown Release Date',
                        style: const TextStyle(fontSize: 14),
                        textAlign: TextAlign.left,
                      ),
                    ],
                  ),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildTvShowResult(Map<String, dynamic> result) {
    return GestureDetector(
      onTap: () {
        widget.onItemTap(result);
      },
      child: Padding(
        padding: const EdgeInsets.all(8.0),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(
            children: [
              Expanded(
                flex: 1,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Image.network(
                    result['poster_path'] ?? '',
                    height: 150,
                  ),
                ),
              ),
              Expanded(
                flex: 2,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        result['name'] ?? '',
                        style: const TextStyle(
                            fontSize: 16, fontWeight: FontWeight.bold),
                        textAlign: TextAlign.left,
                      ),
                      const SizedBox(
                        height: 4,
                      ),
                      Text(
                        result['first_air_date'] ?? 'Unknown First Air Date',
                        style: const TextStyle(fontSize: 14),
                        textAlign: TextAlign.left,
                      ),
                    ],
                  ),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildVideoGameResult(Map<String, dynamic> result) {
    return GestureDetector(
      onTap: () {
        widget.onItemTap(result);
      },
      child: Padding(
        padding: const EdgeInsets.all(8.0),
        child: Container(
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(10),
          ),
          child: Row(
            children: [
              Expanded(
                flex: 1,
                child: Padding(
                    padding: const EdgeInsets.all(8.0),
                    child: Image.network(
                      result['background_image'] ?? '',
                      height: 150,
                    )),
              ),
              Expanded(
                flex: 2,
                child: Padding(
                  padding: const EdgeInsets.all(8.0),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        result['name'] ?? '',
                        style: const TextStyle(
                            fontSize: 16, fontWeight: FontWeight.bold),
                        textAlign: TextAlign.left,
                      ),
                      const SizedBox(
                        height: 4,
                      ),
                      Text(
                        'Platforms: ${result['platforms']?.join(', ')}',
                        style: const TextStyle(fontSize: 14),
                        textAlign: TextAlign.left,
                      ),
                    ],
                  ),
                ),
              )
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _search() async {
    final query = _controller.text;
    final category = widget.selectedCategory.toLowerCase();
    final response = await http.get(Uri.parse(
        'http://10.0.0.104:8000/search?query=$query&category=$category'));
    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      setState(() {
        _searchResults = data['results'];
      });
    } else {
      print('Error: ${response.statusCode}');
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }
}

class DiscoverScreen extends StatefulWidget {
  const DiscoverScreen({Key? key}) : super(key: key);

  @override
  _DiscoverScreenState createState() => _DiscoverScreenState();
}

class _DiscoverScreenState extends State<DiscoverScreen> {
  final TextEditingController _searchController = TextEditingController();
  List<dynamic> groups = []; // This will hold fetched groups

  @override
  void initState() {
    super.initState();
    fetchInitialPublicGroups(); // Fetch initial list of public groups when the screen loads
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text("Discover Groups"),
        actions: [
          IconButton(
            icon: const Icon(Icons.add),
            onPressed: () => _showCreateGroupDialog(),
          ),
          IconButton(
            icon: const Icon(Icons.vpn_key),
            onPressed: () => _showJoinGroupDialog(),
          ),
        ],
      ),
      body: Column(
        children: <Widget>[
          Padding(
            padding: const EdgeInsets.all(8.0),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search for public groups',
                border: const OutlineInputBorder(),
                suffixIcon: IconButton(
                  icon: const Icon(Icons.search),
                  onPressed: () => searchPublicGroups(_searchController.text),
                ),
              ),
            ),
          ),
          Expanded(
            child: ListView.builder(
              itemCount: groups.length,
              itemBuilder: (context, index) {
                var group = groups[index];
                return ListTile(
                  title: Text(group['name']),
                  onTap: () {}, // Define behavior when tapping on a group
                );
              },
            ),
          ),
        ],
      ),
    );
  }

  void _showCreateGroupDialog() {
    TextEditingController groupNameController = TextEditingController();
    bool isPublic = true; // Default to public group

    showDialog(
        context: context,
        builder: (context) {
          return StatefulBuilder(builder: (context, setState) {
            return AlertDialog(
              title: const Text("Create New Group"),
              content: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: groupNameController,
                    autofocus: true,
                    decoration:
                        const InputDecoration(hintText: "Enter group name"),
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text("Public Group"),
                      Switch(
                        value: isPublic,
                        onChanged: (value) {
                          setState(() {
                            isPublic = value;
                            print(isPublic);
                          });
                        },
                      ),
                    ],
                  )
                ],
              ),
              actions: <Widget>[
                TextButton(
                  child: const Text('Cancel'),
                  onPressed: () {
                    Navigator.of(context).pop();
                  },
                ),
                TextButton(
                  child: const Text('Create'),
                  onPressed: () {
                    // Here, send data to the backend to create a new group
                    _createGroup(groupNameController.text, isPublic);
                    Navigator.of(context).pop();
                  },
                ),
              ],
            );
          });
        });
  }

  Future<void> _createGroup(String groupName, bool isPublic) async {
    print(groupName);
    SharedPreferences prefs = await SharedPreferences.getInstance();
    String? owner = prefs.getString('username');
    // Assuming you have a function to call your API to create a group
    final response = await http.post(
      Uri.parse('http://10.0.0.104:8000/create_group'),
      headers: <String, String>{
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: jsonEncode(<String, dynamic>{
        'name': groupName,
        'public': isPublic,
        'owner': owner
      }),
    );

    if (response.statusCode == 200) {
      // Handle response and update UI
      print('Group created successfully');
    } else {
      // Error handling
      print('Failed to create group');
    }
  }

  void _showJoinGroupDialog() {
    TextEditingController groupIdController = TextEditingController();

    showDialog(
      context: context,
      builder: (context) {
        return AlertDialog(
          title: const Text("Join Group"),
          content: TextField(
            controller: groupIdController,
            autofocus: true,
            decoration:
                const InputDecoration(hintText: "Enter group's unique ID"),
          ),
          actions: <Widget>[
            TextButton(
              child: const Text('Cancel'),
              onPressed: () => Navigator.of(context).pop(),
            ),
            TextButton(
              child: const Text('Join'),
              onPressed: () {
                _joinGroup(groupIdController.text);
                Navigator.of(context).pop();
              },
            ),
          ],
        );
      },
    );
  }

  Future<void> _joinGroup(String groupId) async {
    SharedPreferences prefs = await SharedPreferences.getInstance();
    String? username = prefs.getString('username');
    if (username == null) {
      print('No username found in SharedPreferences');
      return;
    }

    final response = await http.post(
      Uri.parse('http://10.0.0.104:8000/join_group_by_id'),
      headers: <String, String>{
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: jsonEncode(<String, String>{
        'groupId': groupId,
        'username': username,
      }),
    );

    if (response.statusCode == 200) {
      // Handle a successful join, maybe update the UI or give a confirmation message
      print('Joined group successfully');
    } else {
      // Error handling
      print('Failed to join group: ${response.body}');
    }
  }

  Future<void> searchPublicGroups(String query) async {
    final response = await http.get(
        Uri.parse('http://10.0.0.104:8000/search_public_groups?query=$query'),
        headers: <String, String>{
          'Content-Type': 'application/json; charset=UTF-8',
        });

    if (response.statusCode == 200) {
      groups = jsonDecode(response.body);
      // Assuming you have a state variable to hold the search results
      setState(() {
        groups = jsonDecode(response
            .body); // Update the UI with the list of found public groups
      });
    } else {
      // Handle errors
      print('Search failed: ${response.statusCode} ${response.body}');
    }
  }

  Future<void> fetchInitialPublicGroups() async {
    try {
      final response = await http.get(
          Uri.parse('http://10.0.0.104:8000/public_groups'),
          headers: <String, String>{
            'Content-Type': 'application/json; charset=UTF-8',
          });

      print(
          "API Response: ${response.body}"); // Add this line to debug the response

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body);
        setState(() {
          groups = List<dynamic>.from(data); // This line is causing the error
        });
      } else {
        print(
            'Failed to fetch public groups: ${response.statusCode} ${response.body}');
      }
    } catch (e, stackTrace) {
      print('An error occurred while fetching data: $e');
      print(stackTrace);
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }
}
